# AGENTS.md

Instructions for coding agents (Codex, Claude Code, others) working on HAT.
Humans: see [CONTRIBUTING.md](CONTRIBUTING.md).

## What this project is

HAT is a local, open-source **passive observer** for coding agents. It captures
Claude Code and Codex hook events, stores them in an append-only, hash-chained
SQLite log, and shows them as a kanban board and run timeline on localhost.

The source of truth for scope and design is
[docs/PROJECT_BRIEF.md](docs/PROJECT_BRIEF.md). **Current scope: v0.1.** Do not
implement v0.2/v0.3 features (MCP server, harness view, discrepancies, LLM
calls) unless explicitly asked.

## Ground rules

1. Read the brief sections relevant to your task before writing code.
2. Record every architecture decision as an ADR in `docs/adr/` (MADR format,
   copy `docs/adr/0000-template.md`). If a change contradicts the brief or an
   accepted ADR, write the ADR as `Proposed` and **ask before applying it**.
3. Hook payload formats for Claude Code and Codex change often. Verify against
   the official docs and use real captured payloads in `fixtures/`. **Never
   invent hook fields.**
4. Given two valid options, pick the simpler and more reversible one. When in
   doubt, ask.
5. A HAT hook must **never** block, noticeably slow down, or break an agent
   session: always exit 0, fail silently towards HAT (log to `~/.hat/logs/`).

## Repository layout

```
packages/core                 event schema (Zod), enums, hashing, redaction
packages/store                SQLite, migrations, append-only log, projections
packages/adapters/claude-code Claude Code payload normalization + hook installer
packages/adapters/codex       Codex payload normalization + hook installer
packages/server               Fastify API, ingest, SSE, local auth
packages/capture              hook runtime (project/Git detection, harness snapshot, spool)
packages/cli                  `hat` binary; the only published package (@hat-tool/cli)
packages/web                  React dashboard
packages/i18n                 en/es catalogs shared by CLI and web
packages/mcp                  placeholder until v0.3
fixtures/                     real, anonymized hook payloads per agent
docs/adr/                     architecture decision records
```

Internal packages are private (`@hat/*`), export TypeScript source directly
(`"exports": "./src/index.ts"`) and are bundled into `@hat-tool/cli` by tsup.

## Commands

```sh
pnpm install          # Node >= 22.13 (24 recommended), pnpm version pinned in package.json
pnpm lint             # Biome (lint + format check); pnpm lint:fix to fix
pnpm typecheck        # tsc per package
pnpm test             # Vitest, all packages
pnpm test packages/core   # one package
pnpm build            # builds the CLI bundle
pnpm check             # everything CI runs
pnpm e2e               # Playwright + axe against the built CLI (build first)
node bench/hook-latency.mjs   # hook latency budget (see docs/REPORT.md)
```

Run `pnpm lint && pnpm typecheck && pnpm test` before every commit.

## Conventions

- **Language:** code, comments, commits, docs and ADRs in English. UI text in
  English and Spanish.
- **TypeScript:** `strict`, no `any` (Biome errors on it), typed errors. Import
  local files with the `.ts` extension.
- **Tests:** colocated as `src/**/*.test.ts`. Code that touches I/O or spans
  packages needs integration tests. Tests must pass on Linux, macOS and
  Windows: use `node:path`, never hard-code `/` separators or `~`.
- **No visible text in code.** Every user-facing string lives in
  `packages/i18n/src/locales/{en,es}.json`; both catalogs must have the same
  keys (enforced by a test).
- **Enums over free text.** States, causes and categories are closed sets,
  stored in canonical English, translated only in the UI.
- **Event names:** `domain.action`, past tense (`tool.completed`).
- **Dates:** UTC ISO 8601 in data; local formatting only in the UI via `Intl`.
- **Event schema changes:** bump `EVENT_SCHEMA_VERSION` (or justify why not),
  add an upcaster and a test. Never rewrite stored events.
- **Internal logs:** structured JSON.
- **Windows:** hooks are Node scripts, never bash. Quote paths with spaces.
- **Dependencies:** licenses compatible with Apache 2.0 only. New build-script
  permissions go in `pnpm-workspace.yaml` (`allowBuilds`) with a reason.
- **Commits:** [Conventional Commits](https://www.conventionalcommits.org/).
  Small, focused PRs. Add a changeset (`pnpm changeset`) for user-facing
  changes to the CLI.

## Definition of done

Tests added; lint, typecheck and CI green on all three OSes; no untranslated
UI text; UI passes axe and works with the keyboard; schema changes versioned;
architecture decisions have an ADR; affected docs updated.
