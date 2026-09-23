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
| [0011](0011-sqlite-driver.md) | SQLite driver | Proposed (pending S2) |
| [0012](0012-npm-package-name.md) | Provisional npm package name @hat-tool/cli | Accepted |
| [0013](0013-biome-lint-format.md) | Use Biome for linting and formatting | Accepted |
