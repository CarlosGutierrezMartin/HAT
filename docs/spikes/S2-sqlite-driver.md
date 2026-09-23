# S2: SQLite driver

- **Status:** Not started
- **Question:** `node:sqlite` (built into Node) or `better-sqlite3` (native addon)?
- **Main criterion:** installs without compilation on Windows, macOS and Linux
  for every supported Node version. Then stability (API status) and
  performance for append-heavy workloads.
- **Decides:** [ADR 0011](../adr/0011-sqlite-driver.md).

## Sources to check

- Node.js, *SQLite* module documentation (stability index per Node version):
  https://nodejs.org/api/sqlite.html
- `better-sqlite3` repository and its prebuilt binaries policy.

## Findings

_To be filled in._
