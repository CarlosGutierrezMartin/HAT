# Hook latency on GitHub Actions runners (2026-09-23)

`node bench/hook-latency.mjs 60`, 60 samples per scenario, real Claude Code
payloads, hook bundle at commit `6eacdc3` (sequential sampling, before the
interleaved version). Times in milliseconds; wall clock of the whole hook
process as seen by the agent.

| Runner | Node | bare `node` p50 / p95 | spool p50 / p95 | server p50 / p95 | SessionStart p50 / p95 |
|---|---|---|---|---|---|
| ubuntu-latest (x64) | 24 | 20.2 / 28.0 | 27.6 / 29.4 | 34.3 / 35.9 | 40.4 / 44.2 |
| macos-latest (arm64) | 24 | 29.2 / 33.9 | 29.6 / 33.8 | 35.7 / 39.3 | 41.7 / 45.1 |
| windows-latest (x64) | 24 | 45.5 / 52.2 | 60.7 / 71.3 | 69.3 / 80.6 | 85.8 / 105.0 |
| windows-latest (x64) | 22 | 38.6 / 54.5 | 58.4 / 97.9 | 52.8 / 58.2 | 55.2 / 61.8 |

Source: job logs of run 35919090691 (all 9 jobs passed the 150 ms gate).

Observed noise: in run 35921232863 a windows-latest / Node 26 runner measured
the bare `node -e ""` baseline at p95 183 ms, so every hook scenario exceeded
150 ms there. The benchmark now interleaves scenarios and gates on
`max(150 ms, bare-Node p95 + 100 ms)`.

Earlier optimization history (Linux, local): ESM bundle p95 144 ms (server) ->
CommonJS bundle 76 ms -> lazy `node:http` and pure-JS SHA-256 72 ms. On
Windows/Node 22, SessionStart p95 measured 162 ms before removing the
`node:crypto` load for small files and 62 ms after (runs 35918473626 and
35919090691; different runner machines, so part of the difference may be
runner noise).
