---
status: "accepted"
date: 2026-12-09
---

# Session import: a second capture channel with deterministic IDs, where hooks win

## Context and Problem Statement

Hooks only see sessions that run after `hat init`. Claude Code and Codex
already keep every session on disk (`~/.claude/projects/**/<session>.jsonl`,
`~/.codex/sessions/YYYY/MM/DD/rollout-*.jsonl`), including tokens per model
call, loaded instruction files and subagents. Importing them gives a new user
a populated board and a harness history on day one, and gives everyone token
usage without setting up OpenTelemetry. But these files are not a documented
API (brief v2 §13), the same session can reach HAT twice (live hooks and a
later import), and the log is append-only, so a bad import cannot be undone.

## Considered Options

1. No import; hooks only.
2. Import into a separate, non-audited table.
3. Import as ordinary events in the same log, tagged with a capture channel,
   with IDs derived from the session so that importing is idempotent, and a
   rule for sessions that hooks already captured.

## Decision Outcome

Chosen option: **3**.

- **Capture channel.** The envelope gains an optional `capture` field:
  `hook`, `transcript`, `otel`, `user` or `hat`. It is additive and optional,
  so `EVENT_SCHEMA_VERSION` stays at 1: every stored event still parses, and a
  missing value means `hook` for agent sources (the only channel before this
  ADR). The UI and metrics can always tell observed facts from reconstructed
  ones.
- **Deterministic IDs.** An imported event's ULID is its timestamp plus
  `sha256(agent, run, record key)`. Importing the same file twice yields the
  same IDs, and the store already ignores duplicate IDs, so `hat import` is
  safe to re-run and the hash chain never holds the same fact twice.
- **Hooks win.** Ingest batches carry `mode: "import"`. The server drops an
  imported event whose run already has live hook events (`skipped` in the
  response). Hooks are first-hand and complete for the turns they saw; mixing
  in a second, differently-shaped copy would double-count tools and turns.
  Token usage is the exception that does not count as live capture, so a run
  with only OTLP usage can still be imported.
- **Defensive, versioned parsers.** One parser per agent
  (`parseClaudeTranscript`, `parseCodexRollout`), each with a parser version,
  tested against anonymized real sessions per agent version under
  `fixtures/*/transcripts|rollouts/<version>/`. Parsers never throw on a
  record they do not know: they count it, and `hat import` reports the
  counts, so format drift is visible instead of silent.
- **Same privacy rules as live capture.** Imported drafts go through the
  project's capture level and secret redaction before they leave the CLI.
- **Bounded by default.** `hat import` reads the last 30 days (`--since 90`,
  `--since all`) and starts the server if needed. It runs only when the user
  asks; it is never automatic.

### Consequences

* Good, because a fresh install shows real history, tokens and the effective
  harness (`instructions.loaded`) from the first minute.
* Good, because idempotent IDs make the import retryable without breaking the
  append-only promise.
* Bad, because parsers must follow agent releases. The drift report and the
  per-version fixtures keep that cost visible and small.
* Bad, because an imported session has less detail than a hooked one (no
  permission prompts, approximate tool timing). The `capture` tag says so.

## More Information

- Formats observed: Claude Code 2.1.317 to 2.1.340, Codex 0.107 to 0.167
  (Codex writes per-call `token_usage_record` from 0.153; earlier versions
  only have cumulative `token_count` events, which the parser falls back to).
- Verified against 79 real local sessions: no rejected events, no malformed
  lines, idempotent on a second run, chain intact.
- Related: [ADR 0004](0004-append-only-hash-chained-log.md) (log),
  [ADR 0008](0008-versioned-event-schema-otel.md) (schema),
  [contributing fixtures](../contributing-fixtures.md#session-files-transcripts-and-rollouts).
