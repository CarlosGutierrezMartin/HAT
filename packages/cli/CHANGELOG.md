# @hat-tool/cli

## 0.1.1

### Patch Changes

- a3188cf: `hat doctor` now fails when the Node.js binary the hooks call exists but no longer starts (for example after a Homebrew upgrade), instead of reporting the hooks as installed while nothing is captured.
- 4f6eb74: `hat start` in the foreground now exits on Ctrl+C even while the dashboard is open in a browser.

## 0.1.0

### Minor Changes

- Add `hat import`: reads the sessions Claude Code and Codex keep on disk (last 30 days by default; `--since`, `--agent`, `--dry-run`) so the board, timelines and token usage fill in from your history. Re-running is safe: imported events have deterministic IDs and sessions captured by hooks are skipped. Unknown record kinds are reported as format drift. Codex tool failures are derived from the result text (exit code lines, "Script failed"), and Claude Code compactions are recorded. See ADR 0028.
- The project overview shows **recurring failures**: tool failures that repeat across runs, grouped by a deterministic signature, with whether each still happens on the current harness. New API: `GET /api/projects/:id/failures`. See ADR 0029.
- Capture the effective harness: Claude Code's `InstructionsLoaded` and `ConfigChange` hooks become `instructions.loaded` and `config.changed` events, also rebuilt from imported transcripts. Every event now records its capture channel (`hook`, `transcript`, `otel`, `user`, `hat`).

- 24d9e64: Add `hat start --background`, `hat stop` and `hat service install|uninstall` (start the server at login with launchd, systemd or the Windows Run key). See ADR 0021.
- 1c2ad67: Add the full v0.1 command set: `hat init` (Claude Code plugin or settings mode, Codex hooks.json, `--dry-run`), `hat start` (local server and dashboard), `hat status`, `hat doctor`, `hat export` and `hat uninstall`, plus the self-contained hook bundle.
- 53a9380: Add `hat setup`, a guided installer: it detects your agents, shows what will change, asks before touching anything and finishes with a health check. A bare `hat init` in a terminal starts it too; `--yes`, `--plain` and flags keep a scriptable path. `hat doctor` gains a summary line, and `pnpm install:local` installs from a checkout in one command.
- 128e892: Add `hat verify`, which checks the event log's hash chain and reports the first break, and the internal `hat rebuild` command, which rebuilds projections from the log.

### Patch Changes

- Screen-reader support is tested again (ADR 0030, replacing ADR 0026): CI checks the accessibility tree of every view in English and Spanish (landmarks, one H1, heading order, named controls and focus stops), and a manual VoiceOver/NVDA pass is part of each release.

- Hooks call the `node` on your PATH when it is the same binary as the one running HAT, so a Homebrew or version-manager upgrade no longer breaks capture. `hat doctor` reports when Claude Code's managed settings set `allowManagedHooksOnly`, which silently blocks HAT's hooks.

- New hard-hat logo and palette across the dashboard (header, favicon, brand stripe) and the terminal (pixel-art hat in truecolor, 256 colours, monochrome or ASCII).
- dd8f5be: `hat doctor` now looks for signs of lost events: recent hook errors, spool files that could not be ingested, tool calls without a result and runs without a start. Resumed sessions no longer keep the end time of their previous exit; run `hat rebuild` once to fix runs recorded before this change.
- 52bbfa5: Add `hat doctor --report [file]`: a shareable Markdown diagnosis (versions, installation, checks and recent logs, with secrets redacted and home paths shortened).
- 51b9542: Add an opt-in fixture capture mode (`captureFixtures` in `~/.hat/config.json`) and the internal `hat fixtures anonymize` command, so contributors can share real, anonymized hook payloads. `hat doctor` warns while capture is on.
- 1b6babe: Add `hat fixtures enable|disable` to turn fixture capture on and off without editing `~/.hat/config.json` by hand.
- 686ada8: The "waiting for you" metric of an active run now includes the wait in progress.
- 8ae9e74: Ship `dist/verify-export.mjs`, a dependency-free script that verifies a `hat export` file without HAT (`node verify-export.mjs events.jsonl`). `hat export --output` now accepts absolute paths.
