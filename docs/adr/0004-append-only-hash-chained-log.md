---
status: accepted
date: 2026-09-23
---

# Append-only, hash-chained event log; the board is a projection

## Context and Problem Statement

HAT must be auditable and able to evolve its data model without losing history.

## Considered Options

* Append-only event log with a global hash chain, plus rebuildable projections
* Mutable relational tables as the source of truth

## Decision Outcome

Chosen option: "Append-only event log with a hash chain", because it makes tampering detectable (`hat verify`), exports verifiable outside HAT (`hat export`), and lets projections (board, runs, tasks) be dropped and rebuilt from the log.

Each event stores `prevHash` and `hash = sha256(prevHash + canonical JSON of the event without hash)`. No `UPDATE` or `DELETE` on `events` except through an explicit retention policy, which is itself logged. Human actions in the dashboard are events with `source: "user"`.

### Consequences

* Good, because the board can never drift from the facts.
* Good, because schema evolution uses upcasters instead of migrations of past data.
* Bad, because the log only grows; retention must be designed explicitly.
* Bad, because a single global chain requires a single writer (see ADR 0005).
