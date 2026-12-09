# Architecture Decision Records

Format: [MADR](https://adr.github.io/madr/). Copy [0000-template.md](0000-template.md),
use the next number, and link it here. Decisions that contradict the project
brief start as `proposed` and need maintainer approval.

| ADR | Title | Status |
|---|---|---|
| [0001](0001-license-apache-2.md) | Use the Apache License 2.0 | Accepted |
| [0002](0002-typescript-pnpm-monorepo.md) | TypeScript in every layer, in a pnpm monorepo | Accepted |
| [0003](0003-passive-observer-v01.md) | HAT v0.1 is a passive observer | Accepted |
| [0004](0004-append-only-hash-chained-log.md) | Append-only, hash-chained event log; the board is a projection | Accepted |
| [0005](0005-single-writer-server-with-spool.md) | The server is the only writer; hooks are short-lived with a spool fallback | Accepted |
| [0006](0006-global-home-per-repo-config.md) | Global storage in ~/.hat with optional per-repository config | Accepted |
| [0007](0007-local-security-model.md) | Local security: loopback only, local token and Host/Origin validation | Accepted |
| [0008](0008-versioned-event-schema-otel.md) | Normalized, versioned event schema aligned with OpenTelemetry GenAI | Accepted |
| [0009](0009-react-aria-components.md) | Use React Aria Components for accessible UI | Accepted |
| [0010](0010-i18n-en-es-canonical-enums.md) | English and Spanish from day one; canonical English enums | Accepted |
| [0011](0011-sqlite-driver.md) | Use node:sqlite as the SQLite driver | Accepted |
| [0012](0012-npm-package-name.md) | Provisional npm package name @hat-tool/cli | Accepted |
| [0013](0013-biome-lint-format.md) | Use Biome for linting and formatting | Accepted |
| [0014](0014-canonical-json-hash-chain.md) | Hash chain over RFC 8785 canonical JSON, with a gap-free sequence number | Accepted |
| [0015](0015-hook-invocation.md) | Async command hooks, exec form, and a dedicated hook bundle | Accepted |
| [0016](0016-install-as-agent-plugin.md) | Distribute HAT's hooks as agent plugins | Accepted |
| [0017](0017-otlp-receiver-for-usage.md) | Receive token usage through a local OTLP/HTTP JSON endpoint | Accepted |
| [0018](0018-zod-single-contract.md) | Zod 4 schemas as the single contract, with generated JSON Schema | Accepted |
| [0019](0019-supply-chain-policy.md) | Supply-chain policy for dependencies | Accepted |
| [0020](0020-frontend-baseline.md) | Frontend baseline for the dashboard | Accepted |
| [0021](0021-background-server-and-login-service.md) | Background server with `hat stop`, and an opt-in login service | Accepted |
| [0022](0022-release-pipeline.md) | Release pipeline: Changesets, npm trusted publishing and an SBOM | Accepted |
| [0023](0023-chain-anchors.md) | Anchor the hash chain outside the database, with optional signatures | Accepted |
| [0024](0024-retention.md) | Explicit, logged retention that keeps the chain verifiable | Accepted |
| [0025](0025-cli-interaction.md) | Guided CLI with @clack/prompts and a plain fallback | Accepted |
| [0026](0026-accessibility-scope.md) | Accessibility scope: automated checks yes, manual screen-reader review no | Superseded by [0030](0030-screen-reader-testing.md) |
| [0027](0027-v01-scope-rebaseline.md) | Release 0.1.0 from what is built; move brief v2's distribution changes to 0.2 | Accepted |
| [0028](0028-session-import.md) | Session import: a second capture channel with deterministic IDs, where hooks win | Accepted |
| [0029](0029-recurring-failures.md) | Recurring failures: deterministic signatures related to harness snapshots | Accepted |
| [0030](0030-screen-reader-testing.md) | Screen-reader support is tested: accessibility-tree checks in CI, a manual pass before releases | Accepted |
