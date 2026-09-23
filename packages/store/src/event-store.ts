import {
  type BoardColumn,
  type BoardThresholds,
  boardColumn,
  canonicalize,
  DEFAULT_BOARD_THRESHOLDS,
  type HatEvent,
  type HatEventDraft,
  hatEventDraftSchema,
  hatEventSchema,
  type RunSignal,
  upcast,
} from "@hat/core";
import { computeEventHash, GENESIS_HASH, type VerifyResult, verifyChain } from "@hat/core/chain";
import { migrate, PROJECTION_TABLES } from "./migrations.ts";
import { applyEvent } from "./projections.ts";
import { type Database, openDatabase, transaction } from "./sqlite.ts";

export interface EventStoreOptions {
  /** Clock for `receivedAt`; injectable for tests. */
  now?: () => Date;
}

export interface AppendResult {
  event: HatEvent;
  /** True when an event with the same `id` was already stored (spool replay). */
  duplicate: boolean;
}

export interface EventQuery {
  runId?: string;
  /** Only events with `seq` greater than this. */
  afterSeq?: number;
  limit?: number;
}

export interface RunRow {
  id: string;
  projectId: string;
  taskId: string;
  source: string;
  sourceVersion: string | null;
  model: string | null;
  harnessSnapshotId: string | null;
  gitBranch: string | null;
  startedAt: string;
  endedAt: string | null;
  lastEventAt: string;
  signal: RunSignal;
  turns: number;
  toolCalls: number;
  toolFailures: number;
}

export interface BoardCard {
  taskId: string;
  title: string | null;
  origin: "auto" | "user";
  goalId: string | null;
  column: BoardColumn;
  attempts: number;
  latestRun: RunRow | null;
}

/**
 * The single writer of the HAT database (ADR 0005). Appends validated events
 * to the hash-chained log and updates projections in the same transaction.
 */
export class EventStore {
  readonly #db: Database;
  readonly #now: () => Date;

  private constructor(db: Database, options: EventStoreOptions) {
    this.#db = db;
    this.#now = options.now ?? (() => new Date());
  }

  static open(path: string, options: EventStoreOptions = {}): EventStore {
    const db = openDatabase(path);
    migrate(db);
    return new EventStore(db, options);
  }

  close(): void {
    this.#db.close();
  }

  /** Latest chain position, or seq 0 and the genesis hash when empty. */
  head(): { seq: number; hash: string } {
    const row = this.#db.prepare("SELECT seq, hash FROM events ORDER BY seq DESC LIMIT 1").get() as
      | { seq: number; hash: string }
      | undefined;
    return row ?? { seq: 0, hash: GENESIS_HASH };
  }

  append(input: HatEventDraft | unknown): AppendResult {
    const draft = hatEventDraftSchema.parse(input);
    return transaction(this.#db, () => {
      const existing = this.#db.prepare("SELECT body FROM events WHERE id = ?").get(draft.id) as
        | { body: string }
        | undefined;
      if (existing) {
        return { event: parseStored(existing.body), duplicate: true };
      }
      const head = this.head();
      const unsealed = {
        ...draft,
        seq: head.seq + 1,
        receivedAt: this.#now().toISOString(),
        prevHash: head.hash,
      };
      // Round-trip through JSON so the hashed value is exactly what is stored.
      const plain = JSON.parse(JSON.stringify(unsealed)) as typeof unsealed;
      const event = hatEventSchema.parse({ ...plain, hash: computeEventHash(plain) });
      this.#db
        .prepare(
          `INSERT INTO events (seq, id, type, project_id, run_id, task_id, occurred_at, hash, body)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          event.seq,
          event.id,
          event.type,
          event.projectId,
          event.runId ?? null,
          event.taskId ?? null,
          event.occurredAt,
          event.hash,
          canonicalize(event),
        );
      applyEvent(this.#db, event);
      return { event, duplicate: false };
    });
  }

  /** Stored events in `seq` order, upcast to the current schema. */
  *iterate(): Generator<HatEvent> {
    for (const row of this.#db.prepare("SELECT body FROM events ORDER BY seq").iterate()) {
      yield parseStored((row as { body: string }).body);
    }
  }

  events(query: EventQuery = {}): HatEvent[] {
    const limit = Math.min(query.limit ?? 500, 5000);
    const rows = query.runId
      ? this.#db
          .prepare(
            "SELECT body FROM events WHERE run_id = ? AND seq > ? ORDER BY occurred_at, seq LIMIT ?",
          )
          .all(query.runId, query.afterSeq ?? 0, limit)
      : this.#db
          .prepare("SELECT body FROM events WHERE seq > ? ORDER BY seq LIMIT ?")
          .all(query.afterSeq ?? 0, limit);
    return rows.map((row) => parseStored((row as { body: string }).body));
  }

  /** Recomputes the whole hash chain from the stored bodies. */
  verify(): VerifyResult {
    const rows = this.#db.prepare("SELECT body FROM events ORDER BY seq").iterate();
    function* bodies() {
      for (const row of rows) {
        yield JSON.parse((row as { body: string }).body) as Record<string, unknown>;
      }
    }
    return verifyChain(bodies());
  }

  /** Drops every projection and replays the log (`hat rebuild`). */
  rebuild(): { events: number } {
    return transaction(this.#db, () => {
      for (const table of PROJECTION_TABLES) {
        this.#db.exec(`DELETE FROM ${table}`);
      }
      let events = 0;
      for (const row of this.#db.prepare("SELECT body FROM events ORDER BY seq").all()) {
        applyEvent(this.#db, parseStored((row as { body: string }).body));
        events++;
      }
      return { events };
    });
  }

  run(id: string): RunRow | null {
    const row = this.#db.prepare("SELECT * FROM runs WHERE id = ?").get(id);
    return row ? toRun(row as Record<string, unknown>) : null;
  }

  projects(): { id: string; firstSeenAt: string; lastSeenAt: string }[] {
    return this.#db
      .prepare("SELECT id, first_seen_at, last_seen_at FROM projects ORDER BY last_seen_at DESC")
      .all()
      .map((r) => {
        const row = r as Record<string, string>;
        return {
          id: row.id ?? "",
          firstSeenAt: row.first_seen_at ?? "",
          lastSeenAt: row.last_seen_at ?? "",
        };
      });
  }

  /** Board cards for a project, with their derived column (brief §8). */
  board(projectId: string, thresholds: BoardThresholds = DEFAULT_BOARD_THRESHOLDS): BoardCard[] {
    const now = this.#now();
    const tasks = this.#db
      .prepare("SELECT * FROM tasks WHERE project_id = ? ORDER BY created_at, id")
      .all(projectId) as Record<string, unknown>[];
    const latestRun = this.#db.prepare(
      "SELECT * FROM runs WHERE task_id = ? ORDER BY started_at DESC, id DESC LIMIT 1",
    );
    const attempts = this.#db.prepare("SELECT count(*) AS n FROM runs WHERE task_id = ?");
    return tasks.map((task) => {
      const id = String(task.id);
      const runRow = latestRun.get(id) as Record<string, unknown> | undefined;
      const run = runRow ? toRun(runRow) : null;
      return {
        taskId: id,
        title: (task.title as string | null) ?? null,
        origin: task.origin as "auto" | "user",
        goalId: (task.goal_id as string | null) ?? null,
        attempts: Number((attempts.get(id) as { n: number }).n),
        latestRun: run,
        column: boardColumn(
          {
            acceptedAt: task.accepted_at as string | null,
            droppedAt: task.dropped_at as string | null,
            latestRun: run ? { signal: run.signal, lastEventAt: run.lastEventAt } : null,
          },
          now,
          thresholds,
        ),
      };
    });
  }
}

function parseStored(body: string): HatEvent {
  return hatEventSchema.parse(upcast(JSON.parse(body) as Record<string, unknown>));
}

function toRun(row: Record<string, unknown>): RunRow {
  const str = (key: string) => (row[key] as string | null) ?? null;
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    taskId: String(row.task_id),
    source: String(row.source),
    sourceVersion: str("source_version"),
    model: str("model"),
    harnessSnapshotId: str("harness_snapshot_id"),
    gitBranch: str("git_branch"),
    startedAt: String(row.started_at),
    endedAt: str("ended_at"),
    lastEventAt: String(row.last_event_at),
    signal: row.signal as RunSignal,
    turns: Number(row.turns),
    toolCalls: Number(row.tool_calls),
    toolFailures: Number(row.tool_failures),
  };
}
