---
status: "accepted"
date: 2026-09-24
---

# Background server with `hat stop`, and an opt-in login service

## Context and Problem Statement

`hat start` runs the server in the foreground. When that terminal closes or
the machine restarts, hooks keep working, but events wait in the spool and
the dashboard looks stale until the user runs `hat start` again. Dogfooding
hit this on day one: after a container restart, 106 spool files were waiting
and the board showed nothing new. No events were lost (ADR 0005), but a board
that silently lags defeats the "how is it going?" view (brief §14).

## Considered Options

1. Keep foreground only and document it.
2. `hat start --background` plus `hat stop`; an explicit, opt-in
   `hat service install|uninstall` that starts the server at login.
3. The hook starts the server when it finds none running.

## Decision Outcome

Chosen option: **2**, because it fixes the stale board without touching the
hook and without installing anything the user did not ask for.

- `hat start --background` spawns `node <bin> start --foreground --no-open`
  detached, sends its output to `~/.hat/logs/server.log`, waits up to 5 s for
  `/api/health`, then prints the dashboard URL (and opens it unless
  `--no-open`).
- `hat stop` calls a new `POST /api/shutdown` (token, Host and Origin checks
  as for every route, ADR 0007). It falls back to killing the recorded PID.
  An HTTP call is used because signals are unreliable on Windows.
- `hat service install|uninstall` writes one per-user unit: a launchd agent
  on macOS (`~/Library/LaunchAgents/hat-tool.server.plist`, `RunAtLoad`,
  restarted only after a crash), a systemd user unit on Linux
  (`hat.service`, enabled with `--now`), or a value in the per-user `Run`
  registry key on Windows that runs `hat start --background` at login. It
  follows the installer rules of `hat init`: dry run, never overwriting a
  file it did not create, a record in `~/.hat/service.json`, and exact
  reversal. `hat doctor` reports it.

*Implementation note (2026-09-24):* the first draft named Task Scheduler for
Windows. The per-user `Run` key was chosen instead because it needs no
administrator rights and no XML task definition. Custom `HAT_HOME` values
must then be user environment variables, which the command prints.

Option 3 was rejected because it breaks brief §11: a hook must be ephemeral
and cheap, and spawning a long-lived process from an agent's hook is
surprising, hard to attribute and adds latency to the first event.

### Consequences

* Good, because the common case (server always on) becomes one command, and
  the hook stays unchanged.
* Good, because every step can be reversed, and nothing runs at login unless
  the user installs the service.
* Bad, because the service adds three platform-specific code paths. CI can
  only test the generated files and dry runs, not real registration.
* Bad, because a new mutating endpoint (`/api/shutdown`) grows the API
  surface. It is protected like every other route.

## More Information

- Brief §11 (hook behaviour), §12 (server), §14 (home view).
- ADR 0005 (single writer, spool), ADR 0007 (local security model).
- Dogfooding note in [ROADMAP.md](../ROADMAP.md).
