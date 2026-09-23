# HAT v0.1: status, architecture, benchmarks and costs

[Español](REPORT.es.md) · Written on 2026-09-23 · Branch
`claude/init-repo-from-doc-lznpw8`

This report consolidates what was built, why, how it performs and what it
costs. Every number comes from a measurement described in
[§5](#5-benchmarks) or from a source listed in [§8](#8-sources). Estimates
are labelled as such.

## Contents

1. [Summary](#1-summary)
2. [Milestones against the brief](#2-milestones-against-the-brief)
3. [Architecture](#3-architecture)
4. [Design](#4-design)
5. [Benchmarks](#5-benchmarks)
6. [Costs](#6-costs)
7. [What is not verified yet](#7-what-is-not-verified-yet)
8. [Sources](#8-sources)
9. [Document index](#9-document-index)

---

## 1. Summary

- **v0.1 milestones M0–M5 are implemented**, with 188 unit/integration tests
  and 15 end-to-end tests. CI is green on Ubuntu, macOS and Windows with
  Node 22, 24 and 26, plus a dashboard e2e job with axe.
- **M6 is pending:** a week of real use and the 0.1.0 release. HAT already
  observed part of its own development (see [§5.6](#56-dogfooding)), which
  found and fixed one bug.
- **HAT spends no LLM tokens.** For an intensive agent session (~394 hook
  events per hour, measured) it costs about 13–27 s of process time and 0.56 MB
  of disk per hour at the default capture level.
- **Developing it with an AI agent cost $34.44 at API list prices** up to the
  start of this report (measured from the session's own usage records, see
  [§6.3](#63-development-with-an-ai-agent)).

## 2. Milestones against the brief

| Milestone | Acceptance criteria (brief §17) | Status |
|---|---|---|
| M0 Scaffolding | CI green on ubuntu, macos, windows with a test per package | ✅ Met (run 35911781107, 9/9 jobs) |
| M1 Core and store | Chain tests incl. tampering, redaction with fixtures, projection rebuild | ✅ Met (`chain.test.ts`, `redact.test.ts`, `event-store.test.ts`, `projections.test.ts`) |
| M2 Capture | S1 fixtures normalized; hook exits 0 on any error; p95 within budget in CI | ✅ Met for Claude Code (real fixtures) and Codex (schema-conformant synthetic fixtures). Latency gate in CI on 3 OSes |
| M3 Server | Integration tests: ingest, event order, rejection without token and with foreign Origin | ✅ Met (`server.test.ts`, 13 tests, real HTTP) |
| M4 Dashboard | axe without violations; keyboard card move e2e; all strings en/es | ✅ Met (5 views × 2 themes, WCAG 2.2 AA tags; keyboard-only move; parity and hardcoded-text tests) |
| M5 Full CLI | init/uninstall e2e on 3 OSes leave agent config as it was | ✅ Met (`cli.test.ts`: byte-identical restore for both agents, both scopes, plugin mode) |
| M6 Release | One week of real use without lost events or agent impact | ⏳ Pending (needs calendar time; see [§7](#7-what-is-not-verified-yet)) |

Research spikes (brief §17): S1 hooks ✅, S2 SQLite driver ✅, S3 Codex
`/goal` partially (not exposed by hooks, goals stay manual), S4 token usage ✅.
Details in [spikes/](spikes/README.md).

## 3. Architecture

```mermaid
flowchart LR
  subgraph Agents
    CC[Claude Code]
    CX[Codex]
  end
  subgraph HAT["HAT (one npm package, local only)"]
    HK["hook.cjs<br/>17 KB, async, always exit 0"]
    SP[("~/.hat/spool/*.jsonl")]
    SV["Fastify server<br/>127.0.0.1, token, Host/Origin"]
    DB[("SQLite (node:sqlite)<br/>append-only hash chain + projections")]
    WEB["React dashboard<br/>board, timeline, settings"]
  end
  CC -- "command hook (JSON stdin)" --> HK
  CX -- "command hook (JSON stdin)" --> HK
  HK -- "POST /api/ingest (300 ms timeout)" --> SV
  HK -. "server down" .-> SP
  SP -. "drained on start" .-> SV
  CC -. "OpenTelemetry (optional)" .-> SV
  CX -. "OpenTelemetry (optional)" .-> SV
  SV --> DB
  SV -- "REST + SSE" --> WEB
```

**Flow.** An agent fires an async command hook. The hook reads the payload,
detects the project and Git state by reading `.git` directly, normalizes the
payload with the agent's adapter, applies the capture level and secret
redaction, and posts it to the server. If the server is down it writes the
batch to the spool and still exits 0. The server is the only writer: it
validates each event, assigns a gap-free `seq`, chains its hash
(`sha256(prevHash + RFC 8785 JSON)`), updates projections in the same
transaction and pushes a summary over SSE. The dashboard refetches what it
shows. Tokens, when the agent exports OpenTelemetry, arrive through
`/v1/logs` and `/v1/traces` as `usage.reported` events.

**Packages.** See [architecture.md](architecture.md) for the package table.
Code size: 6,787 lines of TypeScript source and 2,234 lines of tests.

### Decisions (ADRs)

All 20 decisions are in [adr/](adr/README.md); the ones that go beyond the
brief, and why:

| ADR | Decision | Why it matters |
|---|---|---|
| [0011](adr/0011-sqlite-driver.md) | `node:sqlite` instead of `better-sqlite3` | No native build or install scripts on any OS |
| [0014](adr/0014-canonical-json-hash-chain.md) | RFC 8785 canonical JSON + gap-free `seq` | Exports verifiable with any language; deletions and reordering detectable |
| [0015](adr/0015-hook-invocation.md) | Async command hooks, exec form, self-contained CommonJS bundle | Agents never wait for HAT; Windows paths with spaces need no quoting |
| [0016](adr/0016-install-as-agent-plugin.md) | Claude Code: install as a local plugin | HAT does not rewrite the user's settings; enable/disable from `/plugin` |
| [0017](adr/0017-otlp-receiver-for-usage.md) | Tokens via the agents' OpenTelemetry export | Documented interface instead of undocumented transcripts |
| [0018](adr/0018-zod-single-contract.md) | Zod 4 as the single contract, JSON Schema generated | One definition for validation, types, docs and external tools |
| [0019](adr/0019-supply-chain-policy.md) | No install scripts, 3-day release-age delay | Closes the two most common npm attack paths |
| [0020](adr/0020-frontend-baseline.md) | React Compiler, Tailwind v4, TanStack Router | Cheap live updates; every view has a URL |

## 4. Design

**Direction:** an engineering instrument: safety signage on drafting paper.
Neutral graphite surfaces, safety amber only for the brand and focus, and
colour reserved for states, always paired with an icon and text. A hazard
stripe marks the single column that needs the human.

**Typography**, self-hosted (no external requests, OFL-1.1): Barlow Condensed
for signage, Atkinson Hyperlegible Next for text (designed for legibility),
JetBrains Mono for data.

**Accessibility:** WCAG 2.2 AA target, verified with axe on every view in
both themes; cards move without dragging through a keyboard menu (2.5.7);
polite `aria-live` announcements; visible focus; reduced motion; skip link.
A manual screen-reader review is still pending ([§7](#7-what-is-not-verified-yet)).

| Board (light, "Move to" menu open) | Board (dark, Spanish) |
|---|---|
| ![Board](images/board-light.png) | ![Board dark](images/board-dark-es.png) |

| Project overview | Run timeline |
|---|---|
| ![Overview](images/project-home.png) | ![Timeline](images/run-timeline.png) |

Screenshots use the demo data from `scripts/seed-demo.mjs`.

## 5. Benchmarks

**Fidelity.** Medium: real payloads and real processes, but a single
development machine plus GitHub-hosted runners, not users' machines. Local
machine: Linux x64, 4 vCPU Intel Xeon @ 2.10 GHz, Node 22.22.2. Every
benchmark can be re-run with the commands shown.

### 5.1 Real event volume

Measured by capturing every hook of the Claude Code 2.1.281 session that
built HAT (43 minutes of autonomous work): **284 events, 394 per hour**,
~99% of them `PreToolUse`/`PostToolUse`. Payload sizes: median 2.4 KB, p95
23 KB, max 166 KB. Only the event mix and sizes are kept
(`bench/data/session-profile.json`, no content). An interactive session with
a human typing is expected to be slower than this, so 394/h is a high
estimate.

### 5.2 Hook latency (what the agent sees)

`node bench/hook-latency.mjs`: spawns the real hook with a real payload.
Wall-clock ms per invocation. Budget (brief §11): p95 < 150 ms. The hooks
are async, so this time is not on the agent's critical path anyway.

| Machine | bare `node` p95 | spool p95 | server p95 | SessionStart p95 |
|---|---|---|---|---|
| Local Linux, Node 22 | 36 | 57 | 74 | 72 |
| GitHub ubuntu-latest, Node 24 | 28 | 29 | 36 | 44 |
| GitHub macos-latest (arm64), Node 24 | 34 | 34 | 39 | 45 |
| GitHub windows-latest, Node 24 | 52 | 71 | 81 | 105 |

Full table and history: [bench/results/ci-hook-latency-2026-09-23.md](../bench/results/ci-hook-latency-2026-09-23.md).
Optimizations that the measurements drove: CommonJS bundle instead of ESM
(avoids loading undici, −47%), lazy `node:http`, pure-JS SHA-256 instead of
loading `node:crypto` (Windows SessionStart 162 → 62 ms p95).

### 5.3 Storage (production pipeline, 20,000 events per level)

`node bench/store.ts 20000`: synthesizes payloads with the real event mix and
sizes, runs them through normalization, capture level, redaction, the hash
chain and SQLite on disk.

| Capture level | Stored bytes/event | DB for 20k events | Append rate | Verify 20k | Rebuild 20k | Board query | Export 20k |
|---|---|---|---|---|---|---|---|
| minimal | 918 | 17.5 MiB | 3,147/s | 0.32 s | 1.3 s | 1.1 ms | 0.17 s |
| metadata (default) | 1,413 | 26.9 MiB | 2,972/s | 0.36 s | 1.3 s | 2.4 ms | 0.24 s |
| full | 8,721 | 166.3 MiB | 1,891/s | 1.2 s | 1.7 s | 1.0 ms | 0.84 s |

The average raw payload was 7,202 bytes. The first `full` run stored 15,420
bytes/event because `raw` duplicated the content already normalized; that
was fixed (−43%).

### 5.4 Server and dashboard

`node bench/server.mjs 5000`, against the built CLI:

| Metric | Result |
|---|---|
| Ingest, one event per request (as hooks do), p50 / p95 | 1.2 / 1.8 ms |
| Ingest throughput, sequential / 8 concurrent clients | 755 / 2,084 events/s |
| SSE delivery delay p50 / p95 | 1.0 / 1.6 ms |
| Server resident memory after the load | 102 MiB |
| Dashboard bundle (JS / CSS / fonts) | 672 / 21 / 142 KiB, served from 127.0.0.1 |
| Board with 400 cards, load to first card (Chromium) p50 / max | 0.60 / 0.68 s |

### 5.5 Quality gates

| Gate | Result |
|---|---|
| Unit and integration tests | 188 passed (26 files), on 3 OSes × 3 Node versions |
| End-to-end (Playwright) | 15 passed: keyboard move, i18n, token handling, 10 axe runs |
| axe, WCAG 2.2 AA tags | 0 violations on 5 views × light/dark |
| Hook latency gate | Passing on 3 OSes; relative to bare-Node p95 on degraded runners |
| Config restore after uninstall | Byte-identical (tests with 4-space JSON, CRLF, missing files) |

### 5.6 Dogfooding

HAT was installed on this very Claude Code session (`hat init --scope project
--mode settings`, then `hat start`). The first event went to the spool
because the server was not running yet, and was ingested on start as
designed; `hat doctor` reported all checks green. It found one bug: `hat
status | head` crashed with `EPIPE`; fixed. The one-week dogfooding required
by M6 is still to be done.

## 6. Costs

### 6.1 Running HAT (per user)

| Resource | Cost | Basis |
|---|---|---|
| LLM tokens | **$0**: HAT never calls a model | Design (ADR 0003); no Anthropic, OpenAI or other model SDK in `pnpm-lock.yaml` |
| Process time per agent-hour | ~13–22 s (Linux) to ~27 s (Windows) of short-lived hook processes, wall clock | 394 events/h × p50 hook time on the server path (§5.1, §5.2) |
| Server time per agent-hour | < 1 s | 394 events × ~1.2 ms (§5.4) |
| Disk per agent-hour | 0.36 MB minimal · **0.56 MB metadata** · 3.4 MB full | §5.3 × 394 events/h |
| Disk per month, 4 agent-hours/day, 22 days (example) | 31 MB · **48 MB** · 300 MB | Same, × 88 h |
| Memory | ~100 MiB while the server runs | §5.4 |
| Network | None beyond loopback | ADR 0007 |

Optional OpenTelemetry export (for token counts) adds no LLM cost; the agent
sends records it already produces.

### 6.2 Continuous integration

Measured wall-clock time per push (run 35919090691 plus the e2e job of run
35921232863):

| OS | Jobs | Time per job | Total per push |
|---|---|---|---|
| Ubuntu | 3 + e2e | 33–52 s; e2e 74 s | ~3.2 min |
| macOS | 3 | 26–33 s | ~1.5 min |
| Windows | 3 | 87–94 s | ~4.5 min |

The repository is private, so these minutes count against the owner's GitHub
plan. GitHub's usage API returned 0 billable ms for run 35919090691. Current
per-minute rates and OS multipliers must be checked on GitHub's official
billing documentation; they could not be retrieved from the build
environment, so no price is quoted here.

### 6.3 Development with an AI agent

Measured from the usage records of this Claude Code session (main agent,
one subagent and two nested test sessions), 19:12–21:24 UTC on 2026-09-23,
priced at Anthropic's list prices from the Claude API reference bundled with
Claude Code 2.1.281 (Opus 5.5: $4 input, $20 output, $0.20 cache read per
MTok; cache writes 2× input for the 1-hour TTL this environment uses; Haiku
4.5: $1 / $5):

| Model | Requests | Output tokens | Cache read | Cache write | Cost |
|---|---|---|---|---|---|
| Claude Opus 5.5 | 274 | 396,483 | 102.2 M | 746,570 | $34.34 |
| Claude Haiku 4.5 | 8 | 316 | 185,429 | 40,191 | $0.10 |
| **Total** | | | | | **$34.44** |

Covers M0–M5, the research spikes, fixtures, benchmarks and all
documentation except this report, whose writing adds a few dollars more.
These are API list-price equivalents: on a subscription plan the actual
charge is different.

### 6.4 Remaining work to 0.1.0 (estimate)

| Item | Effort (estimate) |
|---|---|
| One week of dogfooding and fixing what it finds | 1 calendar week; 1–3 agent sessions like this one, i.e. roughly $30–100 at list prices |
| Real fixtures: Codex (all hooks), Claude Code on macOS/Windows, missing Claude events | 1–2 h with the agents installed |
| Manual screen-reader review (NVDA and VoiceOver) | 2–4 h |
| Claim the `@hat-tool` npm scope and set up provenance publishing | 1–2 h |
| Confirm Codex `conversation.id` = hook `session_id`, and Codex project skills folder | < 1 h with Codex |

## 7. What is not verified yet

Stated plainly so nothing is mistaken for a fact:

- **Codex was not run.** Its fixtures match the official schemas from the
  Codex source, but they are not captures. The link between Codex telemetry
  (`conversation.id`) and hook `session_id` is unconfirmed.
- **Claude Code fixtures come from Linux only.** `PermissionRequest`,
  `Notification`, `StopFailure` and `PostCompact` are mapped from the official
  docs, not from captures.
- **The plugin install (ADR 0016) was verified with the real `claude` CLI**
  in an isolated config directory, but CI tests it with a simulated CLI.
- **No screen-reader review** has been done yet; axe covers automated rules
  only.
- **One week of real use (M6)** has not happened.
- The official Codex, OpenTelemetry, W3C, IETF and GitHub documentation sites
  were not reachable from the build environment; where they were needed, the
  primary source used instead is named in the spike or ADR.

## 8. Sources

Official or primary sources, with the version or date checked:

- Anthropic, *Claude Code hooks reference*, *Plugins reference*, *Plugin
  marketplaces*, *Monitoring*: https://code.claude.com/docs/en/ (2026-09-23),
  plus behaviour observed with Claude Code 2.1.281.
- OpenAI Codex source code, commit `ab021e9f`: https://github.com/openai/codex
  (hook schemas, discovery and trust, OpenTelemetry).
- Node.js, *SQLite* (v22 and v24): https://nodejs.org/api/sqlite.html; release
  index https://nodejs.org/dist/index.json.
- RFC 8785 (JCS), via the reference repository
  https://github.com/cyberphone/json-canonicalization.
- ULID spec https://github.com/ulid/spec and reference implementation
  https://github.com/ulid/javascript.
- OpenTelemetry OTLP specification:
  https://github.com/open-telemetry/opentelemetry-proto/blob/main/docs/specification.md.
- gitleaks default rules (MIT), commit `b58d3f10`: https://github.com/gitleaks/gitleaks.
- Anthropic model pricing: Claude API reference bundled with Claude Code
  2.1.281 (cached 2026-06-24).
- GitHub Actions job timings and logs: this repository's workflow runs
  35911781107, 35919090691, 35921232863.
- `@vitejs/plugin-react` 6 README (React Compiler setup), npm registry
  metadata for every dependency (versions and licenses).

## 9. Document index

| Area | Documents |
|---|---|
| Scope | [PROJECT_BRIEF.md](PROJECT_BRIEF.md) |
| Architecture | [architecture.md](architecture.md), [event-schema.md](event-schema.md), [event-schema.json](event-schema.json) |
| Decisions | [adr/](adr/README.md) (0001–0020) |
| Research | [spikes/](spikes/README.md) (S1–S4) |
| Adapters | [adapters/claude-code.md](adapters/claude-code.md), [adapters/codex.md](adapters/codex.md) |
| Users | [user-guide.md](user-guide.md), [user-guide.es.md](user-guide.es.md) |
| Design | §4 above, [images/](images/), [../assets/brand/](../assets/brand/README.md) |
| Benchmarks | [../bench/](../bench/), [../bench/results/](../bench/results/) |
| Contributors | [../AGENTS.md](../AGENTS.md), [../CONTRIBUTING.md](../CONTRIBUTING.md), [../SECURITY.md](../SECURITY.md) |
