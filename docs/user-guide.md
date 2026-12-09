# HAT user guide

[Español](user-guide.es.md)

HAT observes Claude Code and Codex through their hooks and session files, and shows what they do
on a local dashboard. Nothing leaves your machine and HAT never calls an LLM.

## Requirements

- Node.js 22.13 or later (24 recommended), on macOS, Linux or Windows.
- Claude Code and/or Codex installed.

## 1. Install the hooks

```sh
hat setup             # guided: detects agents, shows the changes, asks first
hat init              # the same in a terminal; with flags it is fully scriptable
hat setup --yes       # unattended, with the defaults (also: --plain, --no-start)
hat init --dry-run    # shows exactly what would change, changes nothing
```

- **Scope:** `user` (all projects) or `project` (only the current repository).
  In project scope HAT writes `.claude/settings.local.json` (never the shared
  `.claude/settings.json`) and `.codex/hooks.json`.
- **Claude Code:** when the `claude` command is available, HAT installs itself
  as a local plugin (`hat@hat-local`); otherwise it adds its hooks to your
  settings file (`--mode settings` forces this). New sessions pick the hooks up.
- **Codex:** Codex only runs hooks you trust. Review and trust the HAT hooks in
  Codex after `hat init`. If you move Node.js, run `hat init` again and trust
  them again.
- Every file HAT touches is backed up first to `~/.hat/backups/`.

## 2. Start the dashboard

```sh
hat start             # prints a URL with a one-time token and opens the browser
```

`hat start` runs in the foreground. To keep it running without a terminal:

```sh
hat start --background   # detached; logs to ~/.hat/logs/server.log
hat stop                 # stops it
hat service install      # start it every time you log in (hat service uninstall to undo)
```

`hat service install` uses launchd on macOS, a systemd user unit on Linux and
the per-user Run registry key on Windows. Add `--dry-run` to see what it
would do.

If the server is not running, hooks write events to `~/.hat/spool/` and HAT
ingests them the next time it starts: nothing is lost, but the board only
catches up then.

## 3. Import your past sessions

```sh
hat import                     # last 30 days, Claude Code and Codex
hat import --since 90          # or --since all
hat import --agent codex       # one agent only
hat import --dry-run           # count what would be imported, import nothing
```

HAT reads the session files the agents already keep (`~/.claude/projects/`,
or `CLAUDE_CONFIG_DIR`; `~/.codex/sessions/`, or `CODEX_HOME`). It starts the
server if needed, applies the same capture level and secret redaction as
live capture, and never changes those files.

- **Safe to repeat.** Each imported event gets an ID derived from its session,
  so a second import adds nothing. Sessions HAT already captured with hooks
  are skipped, so nothing is counted twice.
- **Tokens included.** Imported runs show token usage per model call, without
  setting up OpenTelemetry.
- **Format changes are reported.** These files are not a public API. If an
  agent update writes records HAT does not know, `hat import` lists them
  instead of failing; please open an issue with that line.
- Imported runs have less detail than hooked ones (no permission prompts,
  approximate tool timing). Each event records its source
  (`capture: "transcript"`), visible in the raw JSON.

## 4. Use it

- **Overview:** what needs you, what is in progress, what finished recently,
  and **recurring failures**: tool failures that repeat across runs in the
  last 30 days, grouped by tool and message (paths, IDs and numbers masked).
  Each one says whether it still happens on the current harness or has not
  come back since the harness changed.
- **Board:** one card per task. HAT creates a task per agent session, titled
  with its first prompt. Use each card's actions button to mark it done, drop
  it or reopen it (no dragging needed). Create your own tasks with "New task".
- **Run timeline:** every event of a session grouped by turn, with the time
  between events, failures highlighted, details on demand and the raw JSON.
- **Settings:** language, theme, density, capture level.

## Capture levels

| Level | What is stored |
|---|---|
| `minimal` | Event types and times only |
| `metadata` (default) | Tool names, file paths, exit codes; prompts and outputs truncated to 280 characters |
| `full` | Complete payloads, with secrets redacted |

Set it in Settings, or per repository in a versionable `hat.config.json`:

```json
{ "name": "my-app", "captureLevel": "metadata", "harnessFiles": ["AGENTS.md", ".claude/skills/**"] }
```

Secrets (API keys, tokens, private keys, `Authorization` headers, passwords in
URLs and `*_TOKEN=` assignments) are redacted before anything is stored.

## Token usage (optional)

Agents do not put token counts in their hooks. To see tokens, let the agent
export OpenTelemetry to HAT (on the port shown by `hat start`, with the token
from `~/.hat/token`). For Claude Code:

```sh
export CLAUDE_CODE_ENABLE_TELEMETRY=1
export OTEL_LOGS_EXPORTER=otlp
export OTEL_EXPORTER_OTLP_PROTOCOL=http/json
export OTEL_EXPORTER_OTLP_ENDPOINT=http://127.0.0.1:4777
export OTEL_EXPORTER_OTLP_HEADERS="x-hat-token=$(cat ~/.hat/token)"
```

HAT keeps only token counts, model, duration and the agent's own cost
estimate (always labelled as such); it never stores your e-mail or account IDs.

## Other commands

```sh
hat status      # server, spool and installation state
hat doctor      # checks Node, token, hooks, server, spool, log integrity and signs of lost events
hat verify      # verifies the event log's hash chain
hat export --output events.jsonl   # full, verifiable export
```

Anyone can check an export without HAT, with only Node.js:
`node verify-export.mjs events.jsonl`. The script ships in the package
(`dist/verify-export.mjs`) and is attached to every GitHub release.

```sh
hat uninstall   # removes exactly what init added; your data stays in ~/.hat
```

Set `HAT_HOME` to keep HAT's data somewhere other than `~/.hat`.
