---
status: "accepted"
date: 2026-09-24
---

# Guided CLI with @clack/prompts and a plain fallback

## Context and Problem Statement

`hat init` printed raw diffs and plain lines, and installing from source took
several manual commands; the maintainer's first install on macOS failed
because one of them silently ran in the wrong folder. First impressions of a
developer tool happen in the terminal, so installation must be guided,
legible and safe, without breaking scripts, CI or accessibility.

## Considered Options

1. Keep plain output and document better.
2. A hand-written prompt layer on `node:readline`.
3. `@clack/prompts` behind a small `Prompter` interface, with a plain fallback.

## Decision Outcome

Chosen option: **3**, because clack is a mature, small, MIT-licensed library
used by widely known installers, and it already handles keyboard navigation,
Ctrl+C and Unicode fallbacks. Hiding it behind an interface keeps it
replaceable and testable.

- `hat setup` (and a bare `hat init` in a terminal) runs the wizard: system
  check, choices, a summary with an optional exact diff, and **no change until
  the user confirms**. Each step then runs behind a spinner, and a health
  check (the same checks as `hat doctor`) closes it.
- Plain mode (every prompt takes its default, one line per step) is used
  when stdout is not a TTY, `CI` is set, `TERM=dumb`, or `--yes` / `--plain`
  is passed. `hat init` with flags keeps its previous scriptable output.
- Colour is decoration only: every state has an icon and words. `NO_COLOR`
  and `FORCE_COLOR` are honoured, with brand amber in truecolor terminals and
  an ASCII fallback for terminals without Unicode.
- `pnpm install:local` (a dependency-free script) builds, packs and installs
  the CLI from a checkout behind the same kind of progress list, keeps a full
  log for failures, then starts `hat setup`.
- clack is loaded lazily and only by `dist/bin.js`; the hook bundle does not
  include it, so hook latency is unchanged.

### Consequences

* Good, because installation is one command and every change is visible and
  confirmed before it happens.
* Good, because tests drive the wizard through a scripted `Prompter`.
* Bad, because the CLI gains a runtime dependency tree (`@clack/prompts`,
  `@clack/core`, `sisteransi`, `fast-wrap-ansi`, `fast-string-width`, all
  MIT), which the release SBOM lists.
* Bad, because cursor-redrawing prompts are harder for screen readers;
  `--plain` is the accessible path and is documented.

## More Information

- `@clack/prompts` 1.8.1: https://github.com/bombshell-dev/clack (MIT).
- NO_COLOR convention: https://no-color.org.
- ADR 0019 (supply chain), ADR 0021 (background server and login service).
