---
status: "accepted"
date: 2026-09-24
---

# Explicit, logged retention that keeps the chain verifiable

## Context and Problem Statement

Brief §10 allows deleting events only through an explicit retention policy
that is itself recorded. At the measured volume (about 0.56 MB per agent
hour at the default capture level) a heavy user accumulates hundreds of
megabytes a year. The `events` table has triggers that reject every UPDATE
and DELETE, and `verifyChain` expects the chain to start at the genesis hash.

## Considered Options

1. No retention; document manual deletion of `hat.db`.
2. **`hat prune --before <date>`**, which logs a `retention.applied` event,
   deletes older events inside the same transaction, and stores the pruned
   boundary as the new chain anchor.
3. Archive old events to a compressed export, then prune (option 2 plus an
   archive).

## Decision Outcome

Chosen option: **2, with an optional `--archive <file>`** that first writes a
verifiable export of the pruned range. This covers option 3 without making it
mandatory.

- A new migration replaces the delete trigger. DELETE is allowed only while
  `meta.retention_in_progress = '1'`, which only `prune` sets, inside its
  transaction.
- The new event type `retention.applied` carries
  `{ beforeSeq, lastPrunedHash, prunedCount, reason }` and is appended
  **before** the deletion, so the log records its own pruning.
- `meta.chain_anchor` stores `{ seq, hash }` of the last pruned event.
  `verifyChain` starts from it instead of genesis. Anchors (ADR 0023) older
  than the boundary are reported as pruned, not as a break.
- Projections are rebuilt after pruning. Runs whose events were all pruned
  disappear from the board. Pruning never touches `harness_blobs`, which are
  deduplicated and small.
- Schema: adding an event type does not change how any stored event is
  read, so no upcaster is needed and `EVENT_SCHEMA_VERSION` stays the same.
  The database migration that comes with it bumps the database schema
  version, and `migrate()` already refuses to open a database newer than the
  running HAT (`packages/store/src/migrations.ts`).

### Consequences

* Good, because disk use can be bounded without breaking verification.
* Good, because every deletion is visible in the log and in exports.
* Bad, because a pruned log can no longer prove what happened before the
  boundary; `--archive` is the answer when that matters.

## More Information

- Brief §10; ADR 0004, ADR 0014, ADR 0023.
- Storage per event: [REPORT.md](../REPORT.md), benchmarks section.
