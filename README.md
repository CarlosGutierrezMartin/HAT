<p align="center">
  <img src="assets/brand/logo.svg" alt="HAT logo" width="96" height="96">
</p>

<h1 align="center">HAT</h1>
<p align="center"><strong>Harness Engineering &amp; Agentic Organization Tool</strong><br>
A local, open-source observer for Claude Code and Codex.<br>
<a href="README.es.md">Español</a></p>

<p align="center">
  <a href="https://github.com/CarlosGutierrezMartin/HAT/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/CarlosGutierrezMartin/HAT/actions/workflows/ci.yml/badge.svg"></a>
  <img alt="License: Apache-2.0" src="https://img.shields.io/badge/license-Apache--2.0-blue">
  <img alt="Status: pre-release" src="https://img.shields.io/badge/status-pre--release-orange">
</p>

![HAT board](docs/images/board-light.png)

HAT watches what your coding agents do and turns it into an auditable kanban
board, so you can answer one question: **is my harness getting better?**

In harness engineering, when an agent fails the useful question is which
capability its environment is missing: instructions, skills, hooks, tools,
configuration. Some tools orchestrate agents; others trace individual model
calls. HAT sits in between. It connects the **unit of work** (task, attempt,
goal) with the **harness** that produced it.

## Status

**Pre-release, v0.1.** Everything below runs and is tested on Linux, macOS and
Windows (Node 22, 24 and 26). It is being dogfooded before the first npm
release. Details, benchmarks and costs: [docs/REPORT.md](docs/REPORT.md).

| Area | State |
|---|---|
| Capture of Claude Code and Codex hook events | ✅ Done; real payloads captured for Claude Code on Linux |
| Local store: append-only, hash-chained SQLite log | ✅ Done (`hat verify`, `hat export`, standalone verifier) |
| Harness fingerprint at every session start | ✅ Done (data only; the harness view is v0.2) |
| Local server: API, live updates, token and Host/Origin checks | ✅ Done |
| Dashboard: board, run timeline, settings, English and Spanish | ✅ Done; axe (WCAG 2.2 AA) clean |
| CLI with guided installer, background server, login service | ✅ Done |
| Release pipeline to npm (trusted publishing, SBOM) | ✅ Ready; waiting for the first release |
| Real captures of Codex and of macOS/Windows | ⏳ In testing |
| Screen-reader review and a week of real use | ⏳ In testing |

## How it works

```mermaid
flowchart LR
  A[Claude Code / Codex] -- hook event --> H[hat hook<br/>short-lived, never blocks]
  H -- POST 127.0.0.1 --> S[HAT server]
  H -. server down .-> Q[(spool)]
  Q -. on start .-> S
  S --> D[(SQLite<br/>hash-chained log)]
  S -- live updates --> W[Dashboard]
```

1. `hat setup` registers HAT's hooks with your agents. Nothing changes until
   you confirm, and `hat uninstall` reverts it exactly.
2. Each time the agent does something, a tiny hook sends the event to the local
   server. The hook adds about 30–100 ms and never blocks or breaks the agent.
   If the server is down, events wait in a spool and nothing is lost.
3. The server appends every event to a tamper-evident log and updates the
   board. It listens only on `127.0.0.1`.

**What v0.1 does not do:** it does not launch or orchestrate agents, call any
LLM, spend tokens, or send any data off your machine. There is no telemetry.

## Getting started

HAT is not on npm yet. Install it from a checkout (Node.js 22.13+ and pnpm):

```sh
git clone https://github.com/CarlosGutierrezMartin/HAT ~/hat-src
cd ~/hat-src
pnpm install:local
```

This builds and installs the `hat` command, then starts the guided setup. The
setup detects your agents, shows exactly what will change and asks before
touching anything:

![Guided setup](docs/images/setup.png)

Then open Claude Code or Codex in any repository and give it a task; it
appears live on the dashboard. More in the [user guide](docs/user-guide.md).

## Commands

```
hat setup       Guided installation (recommended)
hat start       Start the dashboard (--background to detach)
hat stop        Stop the dashboard server
hat service     Start the server at login (install | uninstall)
hat status      Server, capture and installation state
hat doctor      Diagnose the installation (--report writes a shareable file)
hat verify      Verify the event log's hash chain
hat export      Export events as verifiable JSONL
hat init        Scriptable install (--agent, --scope, --mode, --dry-run)
hat uninstall   Remove exactly what setup/init added
```

## Roadmap

- **v0.1, now:** capture, auditable log, board and timeline. Remaining: real
  captures on more platforms, a screen-reader review, a week of real use, and
  publishing to npm. See [docs/ROADMAP.md](docs/ROADMAP.md).
- **v0.2, harness:** harness versions with diffs, before/after metrics per
  version, recurring failures and manual failure causes.
- **v0.3, interpretation:** an optional MCP self-report for agents, and
  detection of discrepancies between what an agent reports and what the hooks
  recorded.

## Help test it

The [manual test guide](docs/testing.md) lists short, concrete tests
(install, capture, dashboard, integrity, uninstall). Report results as
`T5 ✅` / `T5 ❌` with the output of `hat doctor --report`, or open an issue
with the bug report form.

## Development

```sh
pnpm install
pnpm check        # lint, typecheck, tests and build: what CI runs
pnpm e2e          # dashboard end-to-end and accessibility tests (after build)
```

Repository conventions for humans and agents: [CONTRIBUTING.md](CONTRIBUTING.md)
and [AGENTS.md](AGENTS.md). Design decisions: [docs/adr/](docs/adr/).

## Documentation

- [User guide](docs/user-guide.md) · [Manual tests](docs/testing.md)
- [Report: status, architecture, benchmarks and costs](docs/REPORT.md)
- [Roadmap](docs/ROADMAP.md) · [Architecture](docs/architecture.md)
- [Project brief](docs/PROJECT_BRIEF.md) (Spanish): vision and full scope
- [Security policy](SECURITY.md)

## License

[Apache License 2.0](LICENSE)
