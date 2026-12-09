---
status: "accepted"
date: 2026-12-09
---

# Release 0.1.0 from what is built; move brief v2's distribution changes to 0.2

## Context and Problem Statement

Brief v2 (December 2026) widened v0.1: session import, an agent tree,
`/goal` state, a single binary per platform (Bun or Node SEA, spike S2),
an install script, signed binaries, and an `import.completed` event. Most of
v1's v0.1 was already built, tested on three OSes and packaged for npm
(ADR 0002, 0011, 0022). The maintainer asked to ship v0.1 "where it is most
advanced", to differentiate instead of competing where HAT cannot yet, and to
coexist with other tools; and earlier, that signing is the first thing to cut
if time is short, before Windows support.

## Considered Options

1. Hold 0.1.0 until every v2 v0.1 item exists, including the binary.
2. Release 0.1.0 as a **preview** from the current Node/npm build, with the
   v2 items that most change the product (session import, effective harness,
   recurring failures), and move distribution changes to the next minor.

## Decision Outcome

Chosen option: **2**, because the binary is a distribution change with no
effect on the data model or the API, and it needs spike S2 (cold start,
SQLite, notarization, antivirus) to be decided well. Releasing now gets real
users and real fixtures, which every later decision depends on.

**In 0.1.0 (preview):**

- Live capture with hooks (Claude Code, Codex) on macOS, Linux and Windows.
- `hat import` of Claude Code and Codex sessions ([ADR 0028](0028-session-import.md)).
- Effective harness: loaded instruction files (`instructions.loaded`) and
  config changes (`config.changed`), on top of the snapshot at session start.
- Recurring failures tied to the harness ([ADR 0029](0029-recurring-failures.md)).
- Append-only hash-chained log, anchors, retention, verifiable export.
- Board, run timeline, project home, settings; English and Spanish.
- Token usage from imports or the optional OTLP receiver (ADR 0017), which
  brief v2 places in 0.2 but already exists and is opt-in.

**Moved to 0.2:** single binary and install script (after S2), signed and
notarized binaries, `hat init` offering an import behind a consent screen,
`hat import --watch`, `POST /api/import`, the `import.completed` event, the
agent tree view, `/goal` state in the board, and the `dedupKey` corroboration
events. Until then, hooks keep using Node by absolute, upgrade-stable path,
and `hat doctor` reports when that path is gone.

**Unchanged:** ADR 0026 (no manual screen-reader review) stays in force over
brief v2 §16 until the maintainer decides otherwise; automated axe checks
remain a release gate.

### Consequences

* Good, because users get import, the board and recurring failures now, and
  the release pipeline (trusted publishing, provenance, SBOM) is already proven.
* Good, because nothing here blocks the binary later: hooks are installed by
  `hat init`, which can rewrite them to the binary path in one step.
* Bad, because users need Node.js 22.13+ until the binary ships.
* Bad, because the version is a preview: formats and the API may still change
  before 1.0, which the README says plainly.

## More Information

- Brief v2: [PROJECT_BRIEF.md](../PROJECT_BRIEF.md) §5, §7, §8, §19.
- Related: [ADR 0012](0012-npm-package-name.md), [ADR 0022](0022-release-pipeline.md),
  [ADR 0026](0026-accessibility-scope.md).
