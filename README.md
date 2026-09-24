<p align="center">
  <img src="assets/brand/logo.svg" alt="" width="96" height="96">
</p>

# HAT: Harness Engineering & Agentic Organization Tool

[Español](README.es.md)

> **Status: pre-release.** v0.1 milestones M0–M5 are implemented and tested on
> Linux, macOS and Windows; M6 (a week of dogfooding and the 0.1.0 release) is
> pending. Not published to npm yet. Full status, benchmarks and costs:
> [docs/REPORT.md](docs/REPORT.md).

![HAT board](docs/images/board-light.png)

HAT is a local, open-source observer for coding agents. It turns their activity
into an auditable kanban board and answers one question: **is my harness
getting better?**

When an agent fails, the useful question in harness engineering is which
capability its environment is missing: instructions, skills, hooks, tools,
configuration. Today there are boards that orchestrate agents and platforms
that trace individual model calls. HAT sits in between: it connects the **unit
of work** (task, attempt, goal) with the **harness** that produced it.

## What v0.1 does

- Captures [Claude Code](https://code.claude.com/docs/en/hooks) and
  [Codex](https://developers.openai.com/codex/hooks) events through their
  hooks, on macOS, Linux and Windows.
- Stores them locally in SQLite as an append-only, hash-chained log you can
  verify (`hat verify`) and export (`hat export`).
- Fingerprints your harness (`AGENTS.md`, `CLAUDE.md`, skills, hook config) at
  the start of every session.
- Shows a live kanban board and a per-run timeline at `127.0.0.1`, in English
  and Spanish, accessible (WCAG 2.2 AA target).

## What v0.1 does not do

It does not launch or orchestrate agents, call any LLM, spend tokens, or send
any data off your machine. There is no telemetry.

## Install

HAT is not on npm yet. From a checkout (Node.js 22.13+ and pnpm):

```sh
git clone https://github.com/CarlosGutierrezMartin/HarnessAsana ~/hat-src
cd ~/hat-src
pnpm install:local
```

It builds and installs the `hat` command, then starts a guided setup that
detects your agents, shows exactly what will change, and asks before touching
anything. Run it again any time with `hat setup`.

![Guided setup](docs/images/setup.png)

## CLI

```
hat setup       Guided installation (recommended)
hat init        Install HAT hooks for detected agents
hat start       Start the local server and open the dashboard (--background)
hat stop        Stop the local server
hat service     Start the server at login (install|uninstall)
hat status      Show server and capture status
hat doctor      Diagnose the installation
hat verify      Verify the event log hash chain
hat export      Export events as verifiable JSONL
hat uninstall   Remove exactly what init added
```

## Documentation

- [User guide](docs/user-guide.md)
- [Report: status, architecture, benchmarks and costs](docs/REPORT.md)
- [Project brief](docs/PROJECT_BRIEF.md): vision, scope and roadmap (Spanish)
- [Architecture](docs/architecture.md)
- [Architecture decision records](docs/adr/)
- [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) ·
  [Agent conventions](AGENTS.md)

## License

[Apache License 2.0](LICENSE)
