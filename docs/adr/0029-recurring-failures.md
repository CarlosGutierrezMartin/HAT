---
status: "accepted"
date: 2026-12-09
---

# Recurring failures: deterministic signatures related to harness snapshots

## Context and Problem Statement

HAT's question is "is my harness getting better?". The cheapest useful answer
is a list of failures that keep happening, and whether they still happen
after the harness changed. Brief v2 §11 asks for deterministic failure causes
and §18 for failure rates per tool; tools that analyse sessions (agentsview,
LLM observability platforms) report counts or traces, not "this failure
stopped after you changed AGENTS.md". Grouping must be free, reproducible and
explainable, so it cannot depend on a model.

## Considered Options

1. Group by tool name only.
2. Group by exact error message.
3. Group by tool name plus the error message with the varying parts masked
   (paths, IDs and hashes, URLs, quoted values, numbers), first three lines,
   bounded length.
4. Cluster messages with embeddings or an LLM.

## Decision Outcome

Chosen option: **3**. Option 1 merges unrelated failures, option 2 never
groups (every path and line number differs), and option 4 costs tokens, is
not reproducible and breaks principle 5 of the brief for v0.1.

- `failureSignature(tool, error)` in `core` returns the masked pattern and a
  16-hex-digit hash of tool and pattern. The pattern is shown as-is, so users
  can see why two failures were grouped.
- The signature is computed at read time, not stored: improving the masks
  regroups history without touching the log.
- A pattern is "recurring" when it appears in at least two runs in the window
  (30 days by default). User interrupts are not failures.
- Each pattern reports the harness snapshots of its runs and whether it
  happened on the project's **current** snapshot. "Not seen since the harness
  changed" is observational evidence, not proof; v0.2 adds before/after
  comparisons with run counts so users can judge it.

### Consequences

* Good, because it works on every agent and capture channel, including
  imported history, at zero token cost.
* Good, because the masks are unit-tested and the panel shows its evidence
  (counts, last run link).
* Bad, because masking can over-group two different errors that differ only
  in a quoted value, or under-group messages that embed unmasked variable
  text. The pattern is visible, so both cases are easy to spot and fix.

## More Information

- API: `GET /api/projects/:id/failures?days=N`.
- Related: [ADR 0028](0028-session-import.md), brief v2 §11, §18, §20.
