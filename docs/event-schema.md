# Event schema

The source of truth is the Zod schema in
[`packages/core/src/schema.ts`](../packages/core/src/schema.ts) (ADR 0018).
[`event-schema.json`](event-schema.json) is the JSON Schema (draft 2020-12)
generated from it for external tools. A test fails when it is stale; update it
with `pnpm test -u`.

## Envelope (schema version 1)

| Field | Set by | Notes |
|---|---|---|
| `id` | hook / server for user actions | ULID generated at capture, so spool replays are idempotent |
| `schemaVersion` | producer | `1` |
| `occurredAt` | hook | UTC ISO 8601. Agents send no timestamp, so the hook stamps it |
| `source` | producer | `claude-code`, `codex`, `user`, `hat` |
| `sourceVersion` | hook | Agent version when known |
| `type` | producer | See the list below |
| `projectId`, `runId`, `taskId`, `goalId` | producer | Correlation |
| `git` | hook | `branch`, `headSha` |
| `captureLevel` | hook | `minimal`, `metadata` or `full`: what was kept |
| `payload` | producer | Typed per `type` |
| `raw` | hook | Redacted native payload, only at `full` level |
| `seq` | server | Gap-free chain position, from 1 (ADR 0014) |
| `receivedAt` | server | UTC ISO 8601 |
| `prevHash`, `hash` | server | `hash = sha256(prevHash + JCS(event without hash))` |

## Types

`session.started`, `session.ended`, `prompt.submitted`, `tool.started`,
`tool.completed`, `tool.failed`, `permission.requested`, `turn.stopped`,
`turn.failed`, `turn.interrupted`, `subagent.started`, `subagent.stopped`,
`context.compacted`, `harness.snapshot`, `task.created`, `task.updated`,
`task.accepted`, `task.dropped`, `run.linked`, `goal.created`,
`goal.updated`.

Agent hook mappings: [adapters/claude-code.md](adapters/claude-code.md) and
[adapters/codex.md](adapters/codex.md).

## Verifying an export outside HAT

For each line of `hat export` in order: check `seq` increments by 1 from 1,
`prevHash` equals the previous line's `hash` (64 zeros for the first), and
`hash` equals `sha256(prevHash + JCS(line without "hash"))` using any RFC 8785
implementation.

## Versioning

Incompatible changes bump `schemaVersion` and add an upcaster in
`packages/core/src/upcast.ts`. Stored events are never rewritten.
