# S2: SQLite driver

- **Status:** Done. Decision in [ADR 0011](../adr/0011-sqlite-driver.md).
- **Date checked:** 2026-09-23
- **Question:** `node:sqlite` (built into Node) or `better-sqlite3` (native addon)?
- **Main criterion:** installs without compilation on Windows, macOS and Linux
  for every supported Node version. Then stability and performance.

## Sources

- Node.js v22 docs, *SQLite*: https://nodejs.org/docs/latest-v22.x/api/sqlite.html
- Node.js v24 docs, *SQLite*: https://nodejs.org/docs/latest-v24.x/api/sqlite.html
- Node.js release index: https://nodejs.org/dist/index.json
- Local measurements (below), Node v22.22.2 on Linux x64.

## Findings

### Availability and stability (from the official docs)

| Node line | Status on 2026-09-23 | `node:sqlite` |
|---|---|---|
| 22 (LTS "Jod", latest v22.23.3) | Maintenance LTS | Unflagged since v22.13.0; **Stability 1.1, Active development**. Importing it prints an `ExperimentalWarning` |
| 24 (LTS "Krypton", latest v24.21.0) | Active LTS | **Stability 1.2, Release candidate** since v24.15.0 |
| 26 (latest v26.10.0) | Current (not yet LTS) | Present |

### Installation

- `node:sqlite` ships inside Node: nothing to download or compile, identical on
  all three OSes.
- `better-sqlite3` is a native addon. It depends on an install script to fetch
  a prebuilt binary and falls back to compiling (node-gyp, a C++ toolchain)
  when no prebuilt binary matches the platform and Node ABI. Modern package
  managers block install scripts by default: pnpm 12 refused esbuild's
  postinstall in this very repository until it was approved in
  `pnpm-workspace.yaml` (`allowBuilds`). Every HAT user would face the same
  prompt, or a compile step, on `npm i -g`.

### Features HAT needs

`DatabaseSync` with prepared statements, `exec` for DDL and transactions,
WAL journal mode, `STRICT` tables and triggers. All work on v22.13+.

### Performance (local, indicative)

20,000 single-row transactions, each appending a hash-chained event (sha256
over the previous hash plus the body) in WAL mode with `synchronous=NORMAL`:
**435 ms, about 46,000 events/s**. HAT's expected load is a few events per
second per agent, so the synchronous API is more than sufficient.

A `BEFORE UPDATE` trigger raising `ABORT` rejected updates to the append-only
table as expected.

## Conclusion

Use `node:sqlite`. Require Node ≥ 22.13, recommend Node 24. Keep the driver
behind a small interface in `@hat/store` so switching to `better-sqlite3`
stays a contained change if the API changes before it becomes stable.
