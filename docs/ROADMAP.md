# Roadmap after M5

Status on 2026-09-24: M0–M5 are done and CI is green on Linux, macOS and
Windows (see [REPORT.md](REPORT.md)). This document orders the remaining work
and proposes improvements. Items marked **ADR** change the design and need an
accepted ADR before implementation (AGENTS.md, rule 2).

## Update 2026-12-09: brief v2 and the 0.1.0 preview

Brief v2 widened v0.1. [ADR 0027](adr/0027-v01-scope-rebaseline.md) sets what
ships in 0.1.0 and what moves to 0.2. Done since the last update:

- **Session import** (`hat import`) for Claude Code and Codex, idempotent, with
  versioned parsers and real anonymized fixtures ([ADR 0028](adr/0028-session-import.md)).
- **Effective harness**: `instructions.loaded` and `config.changed` from the
  Claude Code hooks and transcripts.
- **Recurring failures** tied to harness snapshots (item 2.1 below, for
  `tool.failed`; [ADR 0029](adr/0029-recurring-failures.md)).
- Hooks call an upgrade-stable Node path; `hat doctor` flags a missing Node
  binary and Claude Code's `allowManagedHooksOnly`.

Known gap: Codex hooks give `PostToolUse.tool_response` untyped, so live Codex
capture records no `tool.failed` yet; imported rollouts do (from the result
text). Capturing real Codex hook payloads (item 1.2) unblocks mapping it.

Next, for 0.2 (brief v2 §5): single binary after spike S2 and an install
script; `hat init` offering an import behind a consent screen; `hat import
--watch`; agent tree and `/goal` state; harness versions view with
before/after metrics; signed checkpoints.

Priorities: **P0** blocks the 0.1.0 release, **P1** belongs in 0.1.x, **P2**
is v0.2 or later.

## 1. Close v0.1 (M6)

| # | Item | Why | Size | Prio |
|---|---|---|---|---|
| 1.1 | **Fixture capture mode** (done): `"captureFixtures": true` in `~/.hat/config.json` makes the hook also save the untouched payload to `~/.hat/fixtures/<agent>/`, and `hat fixtures anonymize` cleans it. See [contributing-fixtures.md](contributing-fixtures.md) | Real Codex payloads and Claude Code payloads from macOS and Windows are still missing (REPORT §7). Makes it one command for any contributor with a logged-in agent | S | P0 |
| 1.2 | Capture the 4 missing Claude Code events (`PermissionRequest`, `Notification`, `StopFailure`, `PostCompact`) and real Codex events with 1.1 | Their mapping comes from the docs, not from captures (brief §0.5) | S (needs the maintainer's machine) | P0 |
| 1.3 | **Server lifecycle**: `hat start --background` (detached, PID in `server.json`) and `hat stop`; optional `hat service install` for launchd, systemd user units and Windows Task Scheduler | Today, if the user forgets `hat start`, events wait in the spool and the board looks stale. That is the most likely first-week complaint | M | P0 (background), P1 (service) **ADR** |
| 1.4 | **Release pipeline**: Changesets release workflow, npm publish from GitHub Actions with provenance, claim the `@hat-tool` scope, SBOM in the release | ADR 0012 and ADR 0019; nothing is published yet | M | P0 |
| 1.5 | Screen-reader support: accessibility-tree checks in CI (done) and a manual VoiceOver/NVDA pass before each release, see [ADR 0030](adr/0030-screen-reader-testing.md) | Brief v2 §16 | S | P0 |
| 1.6 | Dogfooding week with a loss check: `hat doctor` compares hook invocations (counter in `~/.hat/logs/hook.log`) with ingested events | M6 acceptance: "no lost events". Today loss would be invisible | S | P0 |
| 1.7 | Waiting-time metric counts an open wait up to now, not only closed ones (done) | A run currently in *Needs you* shows 0 s waiting | XS | P1 |

## 2. Quality improvements to what exists

| # | Item | Why | Size | Prio |
|---|---|---|---|---|
| 2.1 | **Recurring failures, deterministic** (done for `tool.failed`, ADR 0029): group `tool.failed` and `turn.failed` by a normalized error signature (tool, exit code, message with paths, numbers and IDs masked) and show *Top recurring failures* per project | Answers "which failures repeat?" (brief §1) with zero tokens, and is the input v0.2 needs for before/after comparisons | M | P1 |
| 2.2 | **Signed chain checkpoints**: after each N events, sign the head hash with a local Ed25519 key (`node:crypto`); `hat verify` checks signatures; `hat export` includes them | A plain hash chain detects edits in the middle but not a full rewrite of the file. Signed checkpoints, or copying the head hash somewhere else (for example a Git note), make a rewrite detectable | M | P1 **ADR** |
| 2.3 | Standalone verifier: a dependency-free `verify-export.mjs` shipped with each release | Brief §10 says exports must be verifiable *outside* HAT | S | P1 |
| 2.4 | Retention: `hat prune --before <date>` that writes a `retention.applied` event and re-anchors the chain | The brief allows deletion only through an explicit, logged policy; there is none yet | M | P2 **ADR** + schema bump |
| 2.5 | Timeline search and filter by event type; virtualized list for runs over 2,000 events | At the measured 394 events/h, a 5-hour run already reaches about 2,000 events | S | P1 |
| 2.6 | Try Node's module compile cache for `hook.cjs` and measure with `bench/hook-latency.mjs` | Windows p95 is 71–105 ms, inside budget but with the least margin. Keep it only if the benchmark shows a gain | XS | P2 |
| 2.7 | Codex token usage: capture Codex OpenTelemetry output for real and confirm how `conversation.id` joins `session_id` | Unverified (REPORT §7); tokens show "not available" for Codex until then | S | P1 |

## 3. v0.2: Harness (brief §4)

The harness snapshots have been stored since v0.1, so v0.2 starts with real
history.

1. **Harness versions view**: list snapshots per project, a file-level diff
   between two versions (the blobs are already stored), and which runs used
   each version.
2. **Before/after comparison**: metrics per harness version (tool failure
   rate, turns per task, time waiting for the human, accepted vs dropped).
   Show sample size and spread, not just averages, and warn when a version has
   too few runs. Task mix changes between versions, so the UI must not claim
   causality.
3. **Manual failure causes**: tag a run or a recurring failure (2.1) with the
   closed `cause` enum from brief §18. This gives the "harness improvements
   board" of v0.3 its input.
4. Command palette (the design already reserves it, brief §14).

## 4. v0.3: Interpretation (design already in brief §18)

MCP server with 2–3 self-report tools, a short skill, deterministic
discrepancy rules and the observer-overhead metric. The MCP specification must
be checked again at that point, because it changes between revisions.

## 5. Ideas beyond the brief (no commitment)

- **Harness lint** (zero tokens): deterministic checks on `AGENTS.md` and
  `CLAUDE.md`: broken links, commands that no longer exist in
  `package.json`, files over a size budget, sections duplicated between
  files. It fits the "legible harness" goal without calling a model.
- **OpenTelemetry export** of HAT events using the GenAI semantic conventions,
  once they leave *Development* status.
- **Shared team instance** (brief, *Future*): needs auth and RBAC, so it is a
  different security model from ADR 0007.

## Recommended order

1. 1.1 → 1.2 (capture) and 1.3 (background start), in parallel with 1.4
   (release pipeline).
2. Start the dogfooding week (1.6) as soon as 1.3 lands; do 1.7 during
   it.
3. Release 0.1.0.
4. 2.1 and 2.2 in 0.1.x, then v0.2 in the order above.

## Execution plan and status

The detailed plan groups the items above into phases. Status on 2026-09-24:

| Phase | Content | Status |
|---|---|---|
| A | Fixture capture mode (1.1) and the [capture guide](contributing-fixtures.md) | Code done; captures need the maintainer's machine (1.2) |
| B | Background server, `hat stop`, login service (1.3) | Done ([ADR 0021](adr/0021-background-server-and-login-service.md)) |
| C | Release pipeline (1.4) and standalone verifier (2.3) | Code done ([ADR 0022](adr/0022-release-pipeline.md)); needs the npm scope, a first publish and the trusted publisher |
| D | Delivery audit in `hat doctor` (1.6), open wait (1.7), dogfooding week | Audit and fix done; the review and the week are manual |
| E | Release 0.1.0 | After B, C and D |
| F | Recurring failures (2.1), timeline search (2.5), compile cache experiment (2.6), anchors (2.2, [ADR 0023](adr/0023-chain-anchors.md)), retention (2.4, [ADR 0024](adr/0024-retention.md)) | Not started |
| G | v0.2: harness versions and diff, before/after metrics, failure causes, command palette | Not started |

Found while dogfooding the delivery audit: a resumed session (same
`session_id`) kept the end time of its previous exit, which skewed run
duration and waiting time. Fixed; `hat rebuild` repairs older data.
