---
status: accepted
date: 2026-09-23
---

# Async command hooks, exec form, and a dedicated hook bundle

## Context and Problem Statement

The brief requires hooks that never block the agent (p95 < 150 ms) and asks to use async execution when the agent supports it. Spike S1 found that both agents support background command hooks, and Claude Code also offers HTTP hooks.

## Considered Options

* Command hooks with `async: true`, calling a small dedicated Node bundle
* Synchronous command hooks
* Claude Code HTTP hooks posting straight to the HAT server

## Decision Outcome

Chosen option: "Async command hooks with a dedicated bundle".

* **Async:** every HAT hook is registered with `async: true`. The agent does not wait for it, so HAT's latency is off the agent's critical path. Exception: Codex always runs `SessionEnd` synchronously (1 s default budget), so that path must stay fast.
* **Exec form on Claude Code:** `command` = absolute path to `node`, `args` = [hook script, agent id, event name]. No shell is involved on any OS, so paths with spaces need no quoting. Codex has no exec form: HAT writes a quoted `command` and a `commandWindows` variant.
* **Dedicated bundle:** `dist/hook.cjs` is built separately from the CLI, is fully self-contained (17 KB, no Zod) and imports only Node built-ins. It stamps `occurredAt`, posts to the server with a ~300 ms timeout, falls back to the spool, writes nothing to stdout and always exits 0.
* **Stable command:** `hat init` copies the bundle to `~/.hat/bin/hook.cjs` and hooks point there, so HAT upgrades do not change the registered command. This matters because Codex invalidates trust when a hook command changes.
* **HTTP hooks rejected** for v0.1: when the server is down, Claude Code treats the connection failure as a non-blocking error and the event is lost, with no spool fallback. They also exist only in Claude Code.

### Consequences

* Good, because agents never wait for HAT.
* Good, because the same mechanism works for both agents on all three OSes.
* Bad, because async events can arrive out of order; handled by `occurredAt` plus `seq` (ADR 0014).
* Bad, because in `claude -p`, async hooks still running at teardown are cancelled; the hook must finish quickly or detach.
* The p95 budget is measured in CI (M2) on the hook process itself.

## More Information

* Spike: [S1](../spikes/S1-hooks.md)
* Anthropic, *Hooks reference*: https://code.claude.com/docs/en/hooks (command hook fields, exec form, async hooks, HTTP response handling)
* Codex source `codex-rs/hooks/src/engine/discovery.rs` at `ab021e9f`

## Implementation notes (2026-09-23)

Measured with `bench/hook-latency.mjs` (Linux x64, Node 22.22, 60 samples,
real Claude Code payloads):

| Version | spool p95 | server p95 |
|---|---|---|
| ESM bundle | 116 ms | 144 ms |
| CommonJS bundle | 64 ms | 76 ms |
| + lazy `node:http`, pure-JS SHA-256 for the project ID | 50 ms | 72 ms |

A bare `node -e ""` takes ~28 ms p50 on the same machine. Findings:

* Importing `node:http` from ESM builds a module facade that evaluates every
  export, which loads undici (Node's `fetch`). CommonJS `require` does not.
* `node:crypto` costs ~13 ms to load, so the hook only loads it for
  `SessionStart` (harness file hashes); project IDs use a small SHA-256
  implementation tested against `node:crypto`.
* `module.enableCompileCache()` was not used: the hook is a single small
  file, so there is little to cache.

CI runs the benchmark on all three OSes and fails if any scenario's p95
exceeds 150 ms.
