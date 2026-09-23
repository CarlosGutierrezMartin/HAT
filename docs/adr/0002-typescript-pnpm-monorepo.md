---
status: accepted
date: 2026-09-23
---

# TypeScript in every layer, in a pnpm monorepo

## Context and Problem Statement

HAT has hooks, a server, a CLI and a web dashboard that must share one event schema. Contributors should not need several toolchains.

## Considered Options

* TypeScript everywhere, pnpm workspaces
* Go or Rust for hooks/server, TypeScript for the web
* npm or Yarn workspaces

## Decision Outcome

Chosen option: "TypeScript everywhere, pnpm workspaces", because one Zod schema can validate data at runtime and type it in hooks, server and web alike, and both target agents live in the Node ecosystem.

Setup at M0 (latest stable versions on the decision date):

* Node.js ≥ 22.13 (see ADR 0011; CI tests 22, 24 and 26), TypeScript 7 in `strict` mode, pnpm 12 pinned via `packageManager`.
* TypeScript is used for type-checking only (`noEmit`). Internal packages (`@hat/*`) are private and export their `.ts` source; the CLI is bundled with tsup (esbuild) into the single published package.
* Vitest for tests; one root config covering all packages.

### Consequences

* Good, because a schema change is caught at compile time across all packages.
* Good, because no build step is needed for internal packages during development.
* Bad, because the hook process pays Node's startup cost; the latency budget (p95 < 150 ms) must be measured in M2.
* Neutral: TypeScript 7 (native compiler) is recent; if a tool proves incompatible we can pin 6.x without code changes.
