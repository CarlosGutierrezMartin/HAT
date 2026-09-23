---
status: "proposed"
date: 2026-09-23
---

# Release pipeline: Changesets, npm trusted publishing and an SBOM

## Context and Problem Statement

Nothing is published yet. Releasing `@hat-tool/cli` (ADR 0012) needs a
repeatable pipeline that fits the supply-chain policy (ADR 0019): no
long-lived tokens, verifiable origin, and a record of what the package
contains.

## Considered Options

1. Manual `npm publish` from a maintainer's machine with 2FA.
2. GitHub Actions with a long-lived npm automation token.
3. GitHub Actions with **npm trusted publishing** (OIDC), Changesets for
   versions and changelog, and a CycloneDX SBOM attached to the GitHub release.

## Decision Outcome

Chosen option: **3**, because it removes stored npm tokens, adds provenance
automatically, and keeps versioning in pull requests.

- `.github/workflows/release.yml` runs on pushes to `main`. It runs
  `pnpm check` and `pnpm build`, then `changesets/action`, which either opens
  the "Version packages" pull request or publishes. Permissions are
  `id-token: write` and `contents: write`, and actions are pinned by SHA
  (ADR 0019).
- Publishing uses npm CLI 11.5.1 or later on Node 22.14 or later, which the
  npm documentation lists as the minimum for trusted publishing.
- `packages/cli/package.json` gets `repository.url` matching the GitHub
  repository exactly, which trusted publishing requires.
- SBOM: install the packed tarball into a clean temporary project with npm,
  run `npm sbom --sbom-format cyclonedx` there, and attach the result to the
  GitHub release. This way the SBOM describes what users install, not the
  pnpm workspace.
- A test checks the tarball contents: `dist/bin.js`, `dist/hook.cjs`,
  `dist/web/`, the standalone export verifier, and no sources.

**Requirements outside the code (the maintainer):**

- Create the `@hat-tool` scope on npmjs.com.
- Configure the trusted publisher (repository, workflow file name
  `release.yml`). The npm documentation describes this setting on the
  package's settings page, so the very first version may need a manual publish
  with 2FA. Confirm this when setting it up.
- **Provenance is only generated from a public repository.** This repository
  is private today. Publish from a private repository without provenance, or
  make the repository public before 0.1.0 (recommended for an open-source
  project).
- Optional, later: stage-only trusted publishing (`npm stage publish`, npm
  11.15.0 or later), so a maintainer approves each version with 2FA. Staging
  cannot create a brand-new package, so it only applies after the first
  release.

### Consequences

* Good, because no npm token is stored in the repository or its secrets, and
  every version links to the workflow run that built it.
* Good, because versions and changelog go through reviewable pull requests.
* Bad, because the first publish and the trusted-publisher setup are manual
  steps, and provenance depends on the repository being public.

## More Information

Official sources, read from the npm documentation source repository
(`npm/documentation`, branch `main`, and `npm/cli`, branch `latest`) on
2026-09-23, because docs.npmjs.com was not reachable from the build
environment:

- *Trusted publishing for npm packages*:
  https://docs.npmjs.com/trusted-publishers (source:
  `content/packages-and-modules/securing-your-code/trusted-publishers.mdx`).
- *Staged publishing for npm packages* (source: `staged-publishing.mdx`, same
  folder).
- *npm-sbom*: https://docs.npmjs.com/cli/v11/commands/npm-sbom (source:
  `npm/cli` `docs/lib/content/commands/npm-sbom.md`).
- GitHub changelog, 2023-07-25, *Publishing with npm provenance from private
  source repositories is no longer supported* (linked from the npm docs).
- Changesets action: https://github.com/changesets/action.
