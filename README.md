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
  <img alt="Status: pre-release" src="https://img.shields.io/badge/status-preview-orange">
</p>

![HAT board](docs/images/board-light.png)

HAT is the **system of record for your harness loop**. It watches what Claude
Code and Codex do, ties every run to the harness that produced it (the
instructions, skills, hooks and settings that were actually loaded), and
answers one question with evidence: **is my harness getting better?**

In harness engineering, when an agent fails the useful question is not "what
did the model do?" but "which capability is my environment missing?". HAT
turns that into a loop you can see: what was loaded, what failed, what you
changed, and whether the failure came back. All of it is deterministic,
local, free of tokens and verifiable.

## What it gives you

- **Your history on day one.** `hat import` reads the sessions Claude Code and
  Codex already keep on disk, so the board fills in minutes, with token
  usage per model call.
- **A live kanban of agent work.** Every session becomes a task that moves on
  its own (Working, Needs you, Review); you accept or drop it. Each run has a
  timeline down to the raw event.
- **The effective harness.** A fingerprint of `AGENTS.md`, `CLAUDE.md`,
  skills and settings at every session, plus the instruction files the agent
  actually loaded and the config changes it saw.
- **Recurring failures, tied to the harness.** Failures that repeat across
  runs are grouped by a deterministic signature, with a plain answer: *still
  happening on the current harness* or *not seen since the harness changed*.
- **An auditable log.** Append-only SQLite with a hash chain, external
  anchors and an export anyone can verify without HAT.

**What it does not do:** it does not launch or orchestrate agents, call any
model, spend tokens, or send data off your machine. There is no telemetry.

## Works alongside your other tools

HAT does one thing and is built to coexist. Use it next to:

| If you want… | Use | HAT adds |
|---|---|---|
| Search and cost analytics across dozens of agents | [agentsview](https://github.com/kenn-io/agentsview) | The harness loop and an auditable record of work |
| A local OpenTelemetry backend for agent metrics | [AI Observer](https://github.com/tobilg/ai-observer), Grafana stacks | Tasks, runs and harness versions on top of the numbers |
| Traces of every model call, evals, prompt management | [Langfuse](https://langfuse.com/integrations/developer-tools/claude-code) | The unit of work and the harness that produced it |
| To launch and supervise agents | Claude Code's agent view, Codex | A passive record of what happened, across both agents |

HAT reads the same session files and hook events as these tools without
changing them, and its hooks never block or slow down your agent.

## How it works

```mermaid
flowchart LR
  A[Claude Code / Codex] -- hook event --> H[hat hook<br/>short-lived, never blocks]
  A -. session files .-> I[hat import]
  H -- POST 127.0.0.1 --> S[HAT server]
  I -- same events, deterministic IDs --> S
  H -. server down .-> Q[(spool)]
  Q -. on start .-> S
  S --> D[(SQLite<br/>hash-chained log)]
  S -- live updates --> W[Dashboard]
```

- **Two capture channels, one log.** Hooks capture live work; the importer
  rebuilds past sessions. Imported events have IDs derived from the session,
  so importing twice changes nothing, and runs that hooks saw are never
  counted twice ([ADR 0028](docs/adr/0028-session-import.md)).
- **Never in the way.** A hook adds about 30 to 100 ms, always exits 0, and
  falls back to a spool when the server is down. Nothing is lost.
- **Robust to agent updates.** Session formats are not a public API, so each
  parser is versioned, tested against anonymized real sessions per agent
  version, and reports record kinds it does not know instead of failing.
- **Private by design.** The server listens only on `127.0.0.1` with a local
  token and Host/Origin checks. Capture levels and secret redaction apply to
  every channel.

## Getting started

HAT needs Node.js 22.13 or later (24 recommended). Until the first npm
release, install it from a checkout with pnpm:

```sh
git clone https://github.com/CarlosGutierrezMartin/HAT ~/hat-src
cd ~/hat-src
pnpm install:local
```

This builds and installs the `hat` command and starts the guided setup, which
detects your agents, shows exactly what will change and asks before touching
anything:

![Guided setup](docs/images/setup.png)

Then:

```sh
hat import             # load the last 30 days of sessions (--since 90, --since all)
hat start              # open the dashboard
hat doctor             # check that capture works
```

Open Claude Code or Codex in any repository and give it a task: it appears
live on the board. More in the [user guide](docs/user-guide.md).

## Commands

```
hat setup       Guided installation (recommended)
hat import      Import past Claude Code and Codex sessions (--since, --agent, --dry-run)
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

## Status

**v0.1.0, preview.** Tested on Linux, macOS and Windows with Node 22, 24 and
26; session importers verified against real Claude Code (2.1.317 to 2.1.340)
and Codex (0.107 to 0.167) sessions. Formats and the API may change before
1.0. Scope of this release: [ADR 0027](docs/adr/0027-v01-scope-rebaseline.md).
Details, benchmarks and costs: [docs/REPORT.md](docs/REPORT.md).

## Roadmap

- **v0.2, harness and cost:** harness versions with diffs, before/after
  metrics per version with sample sizes, single binary per platform, signed
  checkpoints.
- **v0.3, heuristic advisor:** deterministic recommendations for harness
  changes, each linked to the events that justify it, and a check of whether
  the change worked.
- **Later:** optional agent self-reports over MCP, discrepancies between what
  an agent reports and what was recorded, team instances.

Full plan: [docs/ROADMAP.md](docs/ROADMAP.md).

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
