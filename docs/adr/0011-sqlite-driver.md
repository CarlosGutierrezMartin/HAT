---
status: accepted
date: 2026-09-23
---

# Use node:sqlite as the SQLite driver

## Context and Problem Statement

HAT stores its log in SQLite. The driver must install without native compilation on Windows, macOS and Linux for every supported Node version (spike S2).

## Considered Options

* `node:sqlite` (built into Node.js)
* `better-sqlite3` (native addon with prebuilt binaries)

## Decision Outcome

Chosen option: "`node:sqlite`", because it ships with Node: no install script, no prebuilt-binary download, no compiler fallback, and identical behaviour on all three OSes. Its synchronous API (`DatabaseSync`) fits a single-writer server (ADR 0005) and measured about 46,000 hash-chained appends per second, far above HAT's needs.

* Minimum Node version becomes **22.13** (first release with `node:sqlite` unflagged). Node 24 is recommended: the module is a release candidate (Stability 1.2) there since v24.15.0, versus Stability 1.1 on Node 22.
* Only the server process imports the driver. The `ExperimentalWarning` printed on Node 22 is filtered for this one warning, never globally.
* `@hat/store` hides the driver behind a small interface (open, exec, prepare, transaction) so it can be swapped.

### Consequences

* Good, because `npm i -g @hat-tool/cli` never compiles anything and never needs install-script approval.
* Good, because there is one fewer native dependency to audit.
* Bad, because the API is not yet marked stable; minor changes between Node versions are possible. CI tests Node 22, 24 and 26 to catch them early.
* Fallback: `better-sqlite3` behind the same interface.

## More Information

* Spike: [S2](../spikes/S2-sqlite-driver.md)
* Node.js, *SQLite* (v22): https://nodejs.org/docs/latest-v22.x/api/sqlite.html
* Node.js, *SQLite* (v24): https://nodejs.org/docs/latest-v24.x/api/sqlite.html
