import {
  type ApiFailurePattern,
  type BoardColumn,
  type BoardThresholds,
  boardColumn,
  canonicalize,
  DEFAULT_BOARD_THRESHOLDS,
  failureSignature,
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
  /** Token counters from `usage.reported`; `usageReports` is 0 when unavailable. */
  usage: {
    reports: number;
    inputTokens: number;
    outputTokens: number;
    cacheReadTokens: number;
    cacheCreationTokens: number;
    reasoningTokens: number;
    agentEstimatedCostMicros: number;
  };
}

/** Signs of lost events, from the log alone (see `EventStore.deliveryAudit`). */
export interface DeliveryAudit {
  since: string;
  /** Tool calls in ended runs with a `tool.started` but no completion or failure. */
  unmatchedToolCalls: number;
  /** Runs seen since `since` without a `session.started` event. */
  runsWithoutStart: number;
}

/** Deterministic run metrics (brief §16). */
export interface RunMetrics {
  durationMs: number;
  turns: number;
  toolCalls: number;
  toolFailures: number;
  /** Time between `permission.requested` and the run's next event. */
  waitingForHumanMs: number;
}

export interface ProjectSummary {
  id: string;
  name: string | null;
  firstSeenAt: string;
  lastSeenAt: string;
  runs: number;
  tasks: { total: number; accepted: number; dropped: number };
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

  /**
   * True when hooks captured part of this run. Importers skip such runs
   * (ADR 0028): live capture wins, so a session is never counted twice.
   */
  runHasLiveCapture(runId: string): boolean {
    return (
      this.#db
        .prepare(
          `SELECT 1 FROM events
           WHERE run_id = ?
             AND type <> 'usage.reported'
             AND json_extract(body, '$.source') IN ('claude-code', 'codex')
             AND COALESCE(json_extract(body, '$.capture'), 'hook') = 'hook'
           LIMIT 1`,
        )
        .get(runId) !== undefined
    );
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

  projects(): ProjectSummary[] {
    return this.#db
      .prepare(
        `SELECT p.id, p.name, p.first_seen_at, p.last_seen_at,
           (SELECT count(*) FROM runs r WHERE r.project_id = p.id) AS runs,
           (SELECT count(*) FROM tasks t WHERE t.project_id = p.id) AS tasks,
           (SELECT count(*) FROM tasks t WHERE t.project_id = p.id AND t.accepted_at IS NOT NULL) AS accepted,
           (SELECT count(*) FROM tasks t WHERE t.project_id = p.id AND t.dropped_at IS NOT NULL) AS dropped
         FROM projects p ORDER BY p.last_seen_at DESC`,
      )
      .all()
      .map((r) => {
        const row = r as Record<string, string | number | null>;
        return {
          id: String(row.id),
          name: (row.name as string | null) ?? null,
          firstSeenAt: String(row.first_seen_at),
          lastSeenAt: String(row.last_seen_at),
          runs: Number(row.runs),
          tasks: {
            total: Number(row.tasks),
            accepted: Number(row.accepted),
            dropped: Number(row.dropped),
          },
        };
      });
  }

  /** Runs of a task, newest first (its attempts). */
  runsForTask(taskId: string): RunRow[] {
    return this.#db
      .prepare("SELECT * FROM runs WHERE task_id = ? ORDER BY started_at DESC, id DESC")
      .all(taskId)
      .map((r) => toRun(r as Record<string, unknown>));
  }

  task(id: string): { id: string; projectId: string; title: string | null; origin: string } | null {
    const row = this.#db
      .prepare("SELECT id, project_id, title, origin FROM tasks WHERE id = ?")
      .get(id) as Record<string, string | null> | undefined;
    return row
      ? {
          id: String(row.id),
          projectId: String(row.project_id),
          title: row.title ?? null,
          origin: String(row.origin),
        }
      : null;
  }

  goals(
    projectId: string,
  ): { id: string; title: string; status: string; acceptanceCriteria: string[] }[] {
    return this.#db
      .prepare("SELECT * FROM goals WHERE project_id = ? ORDER BY created_at")
      .all(projectId)
      .map((r) => {
        const row = r as Record<string, string | null>;
        return {
          id: String(row.id),
          title: String(row.title),
          status: String(row.status),
          acceptanceCriteria: row.acceptance_criteria
            ? (JSON.parse(row.acceptance_criteria) as string[])
            : [],
        };
      });
  }

  /** Stores harness file contents, content-addressed and deduplicated. */
  putBlobs(blobs: readonly { sha256: string; size: number; content: string }[]): number {
    const insert = this.#db.prepare(
      "INSERT OR IGNORE INTO harness_blobs (sha256, size, content, stored_at) VALUES (?, ?, ?, ?)",
    );
    const now = this.#now().toISOString();
    let stored = 0;
    transaction(this.#db, () => {
      for (const blob of blobs)
        stored += Number(insert.run(blob.sha256, blob.size, blob.content, now).changes);
    });
    return stored;
  }

  blob(sha256: string): string | null {
    const row = this.#db
      .prepare("SELECT content FROM harness_blobs WHERE sha256 = ?")
      .get(sha256) as { content: string } | undefined;
    return row?.content ?? null;
  }

  /**
   * Tool failures that happened in at least `minRuns` runs since `since`,
   * grouped by deterministic signature and related to the harness snapshots
   * of those runs. User interrupts are not failures and are left out.
   */
  recurringFailures(
    projectId: string,
    options: { since: string; minRuns?: number; limit?: number },
  ): ApiFailurePattern[] {
    const minRuns = options.minRuns ?? 2;
    const current = (
      this.#db
        .prepare(
          `SELECT harness_snapshot_id AS id FROM runs
           WHERE project_id = ? AND harness_snapshot_id IS NOT NULL
           ORDER BY started_at DESC LIMIT 1`,
        )
        .get(projectId) as { id: string } | undefined
    )?.id;
    const rows = this.#db
      .prepare(
        `SELECT e.run_id AS runId, e.occurred_at AS at, e.body AS body,
                r.harness_snapshot_id AS harness
         FROM events e LEFT JOIN runs r ON r.id = e.run_id
         WHERE e.project_id = ? AND e.type = 'tool.failed' AND e.occurred_at >= ?
         ORDER BY e.occurred_at, e.seq`,
      )
      .all(projectId, options.since) as {
      runId: string | null;
      at: string;
      body: string;
      harness: string | null;
    }[];
    const groups = new Map<
      string,
      ApiFailurePattern & { runSet: Set<string>; harnessSet: Set<string>; current: boolean }
    >();
    for (const row of rows) {
      const payload = (JSON.parse(row.body) as { payload?: Record<string, unknown> }).payload ?? {};
      if (payload.isInterrupt === true) continue;
      const toolName = typeof payload.toolName === "string" ? payload.toolName : "unknown";
      const error = typeof payload.error === "string" ? payload.error : undefined;
      const sig = failureSignature(toolName, error);
      let g = groups.get(sig.signature);
      if (!g) {
        g = {
          ...sig,
          occurrences: 0,
          runs: 0,
          firstSeenAt: row.at,
          lastSeenAt: row.at,
          lastRunId: row.runId ?? "",
          harnessVersions: 0,
          onCurrentHarness: null,
          runSet: new Set(),
          harnessSet: new Set(),
          current: false,
        };
        groups.set(sig.signature, g);
      }
      g.occurrences++;
      g.lastSeenAt = row.at;
      if (row.runId) {
        g.runSet.add(row.runId);
        g.lastRunId = row.runId;
      }
      if (row.harness) g.harnessSet.add(row.harness);
      if (current && row.harness === current) g.current = true;
    }
    return [...groups.values()]
      .filter((g) => g.runSet.size >= minRuns)
      .map(({ runSet, harnessSet, current: seen, ...g }) => ({
        ...g,
        runs: runSet.size,
        harnessVersions: harnessSet.size,
        onCurrentHarness: current ? seen : null,
      }))
      .sort((a, b) => b.runs - a.runs || b.lastSeenAt.localeCompare(a.lastSeenAt))
      .slice(0, options.limit ?? 10);
  }

  /** Metrics computed from the run's events (brief §16). */
  runMetrics(runId: string): RunMetrics | null {
    const run = this.run(runId);
    if (!run) return null;
    const events = this.#db
      .prepare(
        "SELECT type, occurred_at FROM events WHERE run_id = ? AND type != 'usage.reported' ORDER BY occurred_at, seq",
      )
      .all(runId) as { type: string; occurred_at: string }[];
    let waiting = 0;
    let waitingSince: number | null = null;
    for (const e of events) {
      const t = Date.parse(e.occurred_at);
      if (waitingSince !== null) {
        waiting += t - waitingSince;
        waitingSince = null;
      }
      if (e.type === "permission.requested") waitingSince = t;
    }
    // A run that is still waiting for the human counts the wait up to now.
    if (waitingSince !== null && !run.endedAt) {
      waiting += Math.max(0, this.#now().getTime() - waitingSince);
    }
    const end = run.endedAt ?? run.lastEventAt;
    return {
      durationMs: Math.max(0, Date.parse(end) - Date.parse(run.startedAt)),
      turns: run.turns,
      toolCalls: run.toolCalls,
      toolFailures: run.toolFailures,
      waitingForHumanMs: waiting,
    };
  }

  /**
   * Looks for gaps that point to lost hook events, at zero cost to the hook:
   * unmatched tool calls in ended runs and runs without a start. Both can have
   * innocent causes (a crash, HAT installed mid-session), so callers report
   * them as warnings, not failures.
   */
  deliveryAudit(since: string): DeliveryAudit {
    const unmatched = this.#db
      .prepare(
        `SELECT count(*) AS n FROM events s
         JOIN runs r ON r.id = s.run_id AND r.ended_at IS NOT NULL
         WHERE s.type = 'tool.started' AND s.occurred_at >= ?
           AND json_extract(s.body, '$.payload.toolUseId') IS NOT NULL
           AND NOT EXISTS (
             SELECT 1 FROM events e
             WHERE e.run_id = s.run_id AND e.type IN ('tool.completed', 'tool.failed')
               AND json_extract(e.body, '$.payload.toolUseId') = json_extract(s.body, '$.payload.toolUseId')
           )`,
      )
      .get(since) as { n: number };
    const withoutStart = this.#db
      .prepare(
        `SELECT count(*) AS n FROM runs r
         WHERE r.last_event_at >= ?
           AND NOT EXISTS (
             SELECT 1 FROM events e WHERE e.run_id = r.id AND e.type = 'session.started'
           )`,
      )
      .get(since) as { n: number };
    return { since, unmatchedToolCalls: unmatched.n, runsWithoutStart: withoutStart.n };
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
    usage: {
      reports: Number(row.usage_reports ?? 0),
      inputTokens: Number(row.input_tokens ?? 0),
      outputTokens: Number(row.output_tokens ?? 0),
      cacheReadTokens: Number(row.cache_read_tokens ?? 0),
      cacheCreationTokens: Number(row.cache_creation_tokens ?? 0),
      reasoningTokens: Number(row.reasoning_tokens ?? 0),
      agentEstimatedCostMicros: Number(row.agent_cost_micros ?? 0),
    },
  };
}
