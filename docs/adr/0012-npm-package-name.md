---
status: accepted
date: 2026-09-23
---

# Provisional npm package name @hat-tool/cli

## Context and Problem Statement

The CLI (which bundles server and web) is the only published package. The binary must be called `hat`.

## Considered Options

* `@hat-tool/cli` (scoped)
* `hat` (unscoped)
* `hat-cli` (unscoped)

## Decision Outcome

Chosen option: "`@hat-tool/cli`" as a **provisional** name, binary `hat`.

Checked on the npm registry on 2026-09-23: `hat` and `hat-cli` are already taken; `@hat-tool/cli` returned 404 (not published). The `@hat-tool` scope must still be claimed as an npm organization before the first release.

### Consequences

* Good, because a scope groups any future packages.
* Bad, because users type a longer install name (`npm i -g @hat-tool/cli`).
* Revisit before 0.1.0 if the scope cannot be claimed.
