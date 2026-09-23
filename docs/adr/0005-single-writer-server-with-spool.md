---
status: accepted
date: 2026-09-23
---

# The server is the only writer; hooks are short-lived with a spool fallback

## Context and Problem Statement

Hooks run as separate short-lived processes, possibly in parallel. Concurrent writers to SQLite complicate the hash chain, and a hook must never block or break the agent.

## Considered Options

* Server as single writer; hooks POST events and fall back to a JSONL spool
* Hooks write directly to SQLite

## Decision Outcome

Chosen option: "Server as single writer with spool", because it serialises the hash chain in one place and keeps the hook path cheap: read stdin, normalize, redact, POST with a ~300 ms timeout, otherwise append to `~/.hat/spool/*.jsonl`, and always exit 0.

### Consequences

* Good, because events are never lost when the server is down; they are ingested in order on startup.
* Good, because expensive work (transcripts, diffs) happens asynchronously in the server.
* Bad, because events captured while the server is down appear in the dashboard only after it starts.
