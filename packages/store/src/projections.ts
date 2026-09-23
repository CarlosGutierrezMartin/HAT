import type { RunSignal } from "@hat/core";
import { type HatEvent, truncate } from "@hat/core";
import type { Database } from "./sqlite.ts";

/** Maximum length of an automatic task title taken from the first prompt. */
export const AUTO_TITLE_LIMIT = 80;

/** Deterministic ID of the task created automatically for a run. */
export const autoTaskId = (runId: string) => `auto-${runId}`;

const SIGNAL_BY_TYPE: Partial<Record<HatEvent["type"], RunSignal>> = {
  "session.started": "active",
  "prompt.submitted": "active",
  "tool.started": "active",
  "tool.completed": "active",
  "tool.failed": "active",
  "subagent.started": "active",
  "subagent.stopped": "active",
  "context.compacted": "active",
  "permission.requested": "waiting",
  "turn.stopped": "stopped",
  "turn.interrupted": "interrupted",
  "turn.failed": "failed",
  "session.ended": "ended",
};

const AGENT_SOURCES = new Set(["claude-code", "codex"]);

/**
 * Applies one event to the projection tables. Must be deterministic: replaying
 * the log in `seq` order always yields the same projections. Events may arrive
 * out of `occurredAt` order (async hooks), so time-based fields keep the
 * latest `occurredAt` rather than the latest arrival.
 */
export function applyEvent(db: Database, event: HatEvent): void {
  const at = event.occurredAt;
  db.prepare(
    `INSERT INTO projects (id, first_seen_at, last_seen_at) VALUES (?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET
       first_seen_at = min(first_seen_at, excluded.first_seen_at),
       last_seen_at  = max(last_seen_at, excluded.last_seen_at)`,
  ).run(event.projectId, at, at);

  if (event.runId && AGENT_SOURCES.has(event.source)) {
    applyAgentEvent(db, event, event.runId);
    return;
  }

  switch (event.type) {
    case "task.created":
      db.prepare(
        `INSERT OR IGNORE INTO tasks (id, project_id, goal_id, title, origin, created_at)
         VALUES (?, ?, ?, ?, 'user', ?)`,
      ).run(
        requireId(event.taskId, event),
        event.projectId,
        event.goalId ?? null,
        event.payload.title,
        at,
      );
      break;
    case "task.updated":
      db.prepare("UPDATE tasks SET title = ? WHERE id = ?").run(
        event.payload.title,
        requireId(event.taskId, event),
      );
      break;
    case "task.accepted":
      db.prepare("UPDATE tasks SET accepted_at = ?, dropped_at = NULL WHERE id = ?").run(
        at,
        requireId(event.taskId, event),
      );
      break;
    case "task.dropped":
      db.prepare(
        "UPDATE tasks SET dropped_at = ?, drop_reason = ?, accepted_at = NULL WHERE id = ?",
      ).run(at, event.payload.reason ?? null, requireId(event.taskId, event));
      break;
    case "run.linked":
      linkRun(db, requireId(event.runId, event), requireId(event.taskId, event));
      break;
    case "goal.created":
      db.prepare(
        `INSERT OR IGNORE INTO goals (id, project_id, title, status, acceptance_criteria, created_at, updated_at)
         VALUES (?, ?, ?, 'active', ?, ?, ?)`,
      ).run(
        requireId(event.goalId, event),
        event.projectId,
        event.payload.title,
        json(event.payload.acceptanceCriteria),
        at,
        at,
      );
      break;
    case "goal.updated": {
      const { title, acceptanceCriteria, status } = event.payload;
      db.prepare(
        `UPDATE goals SET
           title = coalesce(?, title),
           acceptance_criteria = coalesce(?, acceptance_criteria),
           status = coalesce(?, status),
           updated_at = ?
         WHERE id = ?`,
      ).run(
        title ?? null,
        json(acceptanceCriteria),
        status ?? null,
        at,
        requireId(event.goalId, event),
      );
      break;
    }
    default:
      break;
  }
}

function applyAgentEvent(db: Database, event: HatEvent, runId: string): void {
  const at = event.occurredAt;
  const taskId = autoTaskId(runId);
  const existing = db.prepare("SELECT id FROM runs WHERE id = ?").get(runId);
  if (!existing) {
    db.prepare(
      `INSERT OR IGNORE INTO tasks (id, project_id, title, origin, created_at)
       VALUES (?, ?, NULL, 'auto', ?)`,
    ).run(taskId, event.projectId, at);
    db.prepare(
      `INSERT INTO runs (id, project_id, task_id, source, started_at, last_event_at, signal, signal_at)
       VALUES (?, ?, ?, ?, ?, ?, 'active', ?)`,
    ).run(runId, event.projectId, taskId, event.source, at, at, at);
  }

  db.prepare(
    `UPDATE runs SET
       started_at     = min(started_at, ?),
       last_event_at  = max(last_event_at, ?),
       source_version = coalesce(?, source_version),
       git_branch     = coalesce(?, git_branch)
     WHERE id = ?`,
  ).run(at, at, event.sourceVersion ?? null, event.git?.branch ?? null, runId);

  const signal = SIGNAL_BY_TYPE[event.type];
  if (signal) {
    db.prepare("UPDATE runs SET signal = ?, signal_at = ? WHERE id = ? AND signal_at <= ?").run(
      signal,
      at,
      runId,
      at,
    );
  }

  switch (event.type) {
    case "session.started":
      db.prepare(
        "UPDATE runs SET model = coalesce(?, model), harness_snapshot_id = coalesce(?, harness_snapshot_id) WHERE id = ?",
      ).run(event.payload.model ?? null, event.payload.harnessSnapshotId ?? null, runId);
      break;
    case "session.ended":
      db.prepare("UPDATE runs SET ended_at = max(coalesce(ended_at, ?), ?) WHERE id = ?").run(
        at,
        at,
        runId,
      );
      break;
    case "prompt.submitted": {
      db.prepare("UPDATE runs SET turns = turns + 1 WHERE id = ?").run(runId);
      const prompt = event.payload.prompt?.trim();
      if (prompt) {
        db.prepare(
          `UPDATE tasks SET title = ?
           WHERE title IS NULL AND origin = 'auto'
             AND id = (SELECT task_id FROM runs WHERE id = ?)`,
        ).run(truncate(prompt.replace(/\s+/g, " "), AUTO_TITLE_LIMIT), runId);
      }
      break;
    }
    case "tool.started":
      db.prepare("UPDATE runs SET tool_calls = tool_calls + 1 WHERE id = ?").run(runId);
      break;
    case "tool.failed":
      db.prepare("UPDATE runs SET tool_failures = tool_failures + 1 WHERE id = ?").run(runId);
      break;
    default:
      break;
  }
}

/** Moves a run to another task and removes the automatic task it leaves empty. */
function linkRun(db: Database, runId: string, taskId: string): void {
  const run = db.prepare("SELECT task_id FROM runs WHERE id = ?").get(runId) as
    | { task_id: string }
    | undefined;
  if (!run) {
    return;
  }
  db.prepare("UPDATE runs SET task_id = ? WHERE id = ?").run(taskId, runId);
  db.prepare(
    `DELETE FROM tasks WHERE id = ? AND origin = 'auto'
       AND NOT EXISTS (SELECT 1 FROM runs WHERE task_id = ?)`,
  ).run(run.task_id, run.task_id);
}

function requireId(value: string | undefined, event: HatEvent): string {
  if (!value) {
    throw new Error(`Event ${event.id} (${event.type}) is missing a required ID`);
  }
  return value;
}

function json(value: unknown): string | null {
  return value === undefined ? null : JSON.stringify(value);
}
