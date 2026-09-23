---
status: proposed
date: 2026-09-23
---

# SQLite driver

## Context and Problem Statement

HAT stores its log in SQLite. The driver must install without native compilation on Windows, macOS and Linux for every supported Node version.

## Considered Options

* `node:sqlite` (built into Node.js)
* `better-sqlite3` (native addon with prebuilt binaries)

## Decision Outcome

Pending spike [S2](../spikes/S2-sqlite-driver.md). This ADR will be completed with the evidence and moved to `accepted` before M1 uses a driver.

### Consequences

To be determined.

## More Information

* Node.js, *SQLite*: https://nodejs.org/api/sqlite.html
