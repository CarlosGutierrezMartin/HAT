---
status: accepted
date: 2026-09-23
---

# Supply-chain policy for dependencies

## Context and Problem Statement

HAT runs on developer machines next to coding agents and reads their activity. A compromised dependency would be a serious incident. Recent npm supply-chain attacks relied on install scripts and on freshly published malicious versions.

## Considered Options

* Default package-manager behaviour
* Explicit supply-chain settings in the repository

## Decision Outcome

Chosen option: "Explicit settings".

* **No install scripts by default:** pnpm's `allowBuilds` stays deny-by-default; each exception is listed in `pnpm-workspace.yaml` with a reason.
* **Release-age delay:** `minimumReleaseAge: 4320` (3 days). pnpm refuses versions published more recently, which gives the ecosystem time to detect and unpublish malicious releases. Verified locally: adding a TypeScript nightly published that day was rejected.
* **Frozen lockfile in CI** (`pnpm install --frozen-lockfile`).
* **Few runtime dependencies:** prefer Node built-ins (`node:sqlite`, `node:crypto`, `fetch`). Every new runtime dependency needs a reason in its PR.
* **Releases (M6):** publish from CI with npm provenance; the exact setup is verified against npm's documentation at release time.

### Consequences

* Good, because the two most common attack paths are closed by default.
* Bad, because urgent security fixes to a dependency need an explicit `minimumReleaseAgeExclude` entry.
