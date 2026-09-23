---
status: accepted
date: 2026-09-23
---

# Use Biome for linting and formatting

## Context and Problem Statement

The brief leaves the choice between Biome and ESLint + Prettier to an ADR.

## Considered Options

* Biome
* ESLint + Prettier

## Decision Outcome

Chosen option: "Biome", because a single tool with a single config covers lint and format, is fast on all three OSes and needs fewer dependencies. `biome ci` runs in CI; `noExplicitAny` is an error.

### Consequences

* Good, because there is less configuration and fewer packages to keep compatible.
* Bad, because some ESLint plugins have no Biome equivalent. If the i18n rule in brief §14 needs one, a small custom check or test is preferred (the catalog parity test already exists).
* Reversible: switching to ESLint + Prettier only touches config files.
