import { EVENT_SCHEMA_VERSION } from "@hat/core";
import { type Database, transaction } from "./sqlite.ts";

/**
 * Ordered, append-only list of migrations. Never edit a released migration;
 * add a new one. `events` is the source of truth; every other table is a
 * projection that `rebuild()` can drop and recreate from the log.
 */
export const MIGRATIONS: readonly string[] = [
  `
  CREATE TABLE IF NOT EXISTS meta (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
  ) STRICT;

  CREATE TABLE events (
    seq         INTEGER PRIMARY KEY,
    id          TEXT NOT NULL UNIQUE,
    type        TEXT NOT NULL,
    project_id  TEXT NOT NULL,
    run_id      TEXT,
    task_id     TEXT,
    occurred_at TEXT NOT NULL,
    hash        TEXT NOT NULL,
    body        TEXT NOT NULL
  ) STRICT;
  CREATE INDEX events_by_run ON events (run_id, occurred_at, seq);

  CREATE TRIGGER events_append_only_update BEFORE UPDATE ON events
  BEGIN SELECT RAISE(ABORT, 'events is append-only'); END;
  CREATE TRIGGER events_append_only_delete BEFORE DELETE ON events
  BEGIN SELECT RAISE(ABORT, 'events is append-only'); END;

  CREATE TABLE projects (
    id            TEXT PRIMARY KEY,
    first_seen_at TEXT NOT NULL,
    last_seen_at  TEXT NOT NULL
  ) STRICT;

  CREATE TABLE goals (
    id                  TEXT PRIMARY KEY,
    project_id          TEXT NOT NULL,
    title               TEXT NOT NULL,
    status              TEXT NOT NULL,
    acceptance_criteria TEXT,
    created_at          TEXT NOT NULL,
    updated_at          TEXT NOT NULL
  ) STRICT;

  CREATE TABLE tasks (
    id          TEXT PRIMARY KEY,
    project_id  TEXT NOT NULL,
    goal_id     TEXT,
    title       TEXT,
    origin      TEXT NOT NULL CHECK (origin IN ('auto', 'user')),
    created_at  TEXT NOT NULL,
    accepted_at TEXT,
    dropped_at  TEXT,
    drop_reason TEXT
  ) STRICT;
  CREATE INDEX tasks_by_project ON tasks (project_id);

  CREATE TABLE runs (
    id                  TEXT PRIMARY KEY,
    project_id          TEXT NOT NULL,
    task_id             TEXT NOT NULL,
    source              TEXT NOT NULL,
    source_version      TEXT,
    model               TEXT,
    harness_snapshot_id TEXT,
    git_branch          TEXT,
    started_at          TEXT NOT NULL,
    ended_at            TEXT,
    last_event_at       TEXT NOT NULL,
    signal              TEXT NOT NULL,
    signal_at           TEXT NOT NULL,
    turns               INTEGER NOT NULL DEFAULT 0,
    tool_calls          INTEGER NOT NULL DEFAULT 0,
    tool_failures       INTEGER NOT NULL DEFAULT 0
  ) STRICT;
  CREATE INDEX runs_by_task ON runs (task_id, started_at);
  `,
  `
  ALTER TABLE projects ADD COLUMN name TEXT;

  ALTER TABLE runs ADD COLUMN input_tokens          INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE runs ADD COLUMN output_tokens         INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE runs ADD COLUMN cache_read_tokens     INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE runs ADD COLUMN cache_creation_tokens INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE runs ADD COLUMN reasoning_tokens      INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE runs ADD COLUMN agent_cost_micros     INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE runs ADD COLUMN usage_reports         INTEGER NOT NULL DEFAULT 0;

  CREATE TABLE harness_snapshots (
    id            TEXT PRIMARY KEY,
    project_id    TEXT NOT NULL,
    first_seen_at TEXT NOT NULL,
    files         TEXT NOT NULL
  ) STRICT;

  -- Content-addressed harness file contents (brief §18). Not a projection:
  -- contents are not in the event log, so rebuild() keeps this table.
  CREATE TABLE harness_blobs (
    sha256    TEXT PRIMARY KEY,
    size      INTEGER NOT NULL,
    content   TEXT NOT NULL,
    stored_at TEXT NOT NULL
  ) STRICT;
  `,
];

export const PROJECTION_TABLES = [
  "runs",
  "tasks",
  "goals",
  "projects",
  "harness_snapshots",
] as const;

export function migrate(db: Database): number {
  db.exec("CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;");
  const row = db.prepare("SELECT value FROM meta WHERE key = 'db_schema_version'").get() as
    | { value: string }
    | undefined;
  const current = row ? Number(row.value) : 0;
  if (current > MIGRATIONS.length) {
    throw new Error(`Database schema ${current} is newer than this HAT (${MIGRATIONS.length})`);
  }
  for (let version = current; version < MIGRATIONS.length; version++) {
    transaction(db, () => {
      db.exec(MIGRATIONS[version] as string);
      const upsert = db.prepare(
        "INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value",
      );
      upsert.run("db_schema_version", String(version + 1));
      upsert.run("event_schema_version", String(EVENT_SCHEMA_VERSION));
    });
  }
  return MIGRATIONS.length;
}
