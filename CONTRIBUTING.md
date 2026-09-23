# Contributing to HAT

Thanks for your interest! HAT is in early development (milestone M0/M1 of
v0.1). The plan lives in [docs/PROJECT_BRIEF.md](docs/PROJECT_BRIEF.md) §17.

## Setup

Requirements: Node.js ≥ 22.13 (24 recommended) and pnpm (the exact version is pinned in
`package.json` → `packageManager`; `corepack enable` picks it up).

```sh
pnpm install
pnpm check      # lint, typecheck, test, build
```

## Workflow

1. Open an issue or comment on one before large changes.
2. Keep PRs small and focused. Use
   [Conventional Commits](https://www.conventionalcommits.org/) for commit
   messages (`feat(core): add upcaster registry`).
3. Add tests with your change. CI runs on Ubuntu, macOS and Windows.
4. User-facing CLI changes need a changeset: `pnpm changeset`.
5. Architecture decisions need an ADR in `docs/adr/` (copy the template).
6. Every user-visible string goes in both `en` and `es` catalogs in
   `packages/i18n`.

The full list of conventions, shared with coding agents, is in
[AGENTS.md](AGENTS.md).

## Hook fixtures

Real hook payloads in `fixtures/` must be **anonymized**: remove usernames,
paths under your home directory, repository names, prompts and any secret.

## License

By contributing you agree that your contributions are licensed under the
[Apache License 2.0](LICENSE).
