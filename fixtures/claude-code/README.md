# Claude Code fixtures

Real payloads captured on **2026-09-23** from **Claude Code 2.1.281** on
**Linux x64**, then anonymized with the helper that is now `hat fixtures anonymize` and
reviewed by hand. To add captures, see
[docs/contributing-fixtures.md](../../docs/contributing-fixtures.md).

| File | Captured from |
|---|---|
| `SessionStart.json`, `UserPromptSubmit.json`, `PreToolUse.json`, `PostToolUseFailure.json`, `Stop.json`, `SessionEnd.json` | A `claude -p` session with synchronous command hooks |
| `PostToolUse.json`, `SubagentStart.json`, `SubagentStop.json` | An interactive session with async command hooks |
| `otlp-logs-api-request.json`, `otlp-metrics.json` | The same `claude -p` session exporting OpenTelemetry over `http/json` to a local sink |

Observations not in the official documentation at the time:

- `Stop` and `SubagentStop` also carry `background_tasks` and `session_crons`.
- Tool events carry `effort` (`{ "level": … }`), as documented, and
  `PostToolUse` carries `duration_ms`.
- A `claude -p` session started from inside another session reported the
  parent's `session_id`.
- In `-p` mode, `async: true` hooks for `Stop` did not produce output before
  the process exited (the docs say async hooks still running at teardown are
  cancelled).

Still missing: `PermissionRequest`, `Notification`, `StopFailure`,
`PostCompact`, and captures from macOS and Windows.
