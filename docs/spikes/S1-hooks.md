# S1: Agent hooks

- **Status:** Done. Real Claude Code fixtures captured on Linux (9 hooks);
  Codex fixtures are schema-conformant but synthetic. See [Open items](#open-items).
- **Date checked:** 2026-09-23
- **Question:** Which hooks do Claude Code and Codex expose today, with which
  payloads, and in which files are they configured?

## Sources

| Agent | Source | Version checked |
|---|---|---|
| Claude Code | Anthropic, *Hooks reference*, https://code.claude.com/docs/en/hooks (Markdown version: `hooks.md`) | Docs as of 2026-09-23; mentions features up to v2.1.257 |
| Codex | OpenAI, Codex source code: `codex-rs/hooks/schema/generated/*.input.schema.json`, `codex-rs/config/src/hook_config.rs`, `codex-rs/hooks/src/engine/discovery.rs` at commit `ab021e9f` | `main` on 2026-09-23 |

The official Codex hooks page (https://developers.openai.com/codex/hooks) could
not be reached from the research environment. The Codex source code is the
primary source it is generated from: the input schemas are produced by
`write_hooks_schema_fixtures.rs` from the same Rust types Codex uses at run
time. They are vendored in [`fixtures/codex/schema/`](../../fixtures/codex/schema/).

## Confirmed mapping (replaces the draft table in brief §9)

| HAT event | Claude Code | Codex | Notes |
|---|---|---|---|
| `session.started` | `SessionStart` | `SessionStart` | Codex always sends `model`; Claude Code only sometimes. Both send `source` (`startup`, `resume`, `clear`, `compact`, + `fork` in Codex) |
| `session.ended` | `SessionEnd` | `SessionEnd` | Short budgets: Claude Code shares 1.5 s across all SessionEnd hooks; Codex defaults to 1 s, max 3 s |
| `prompt.submitted` | `UserPromptSubmit` | `UserPromptSubmit` | Both carry `prompt` (subject to capture level) |
| `tool.started` | `PreToolUse` | `PreToolUse` | Both carry `tool_name`, `tool_input`, `tool_use_id` |
| `tool.completed` | `PostToolUse` | `PostToolUse` | Codex `tool_response` is untyped JSON |
| `tool.failed` | `PostToolUseFailure` | none | Claude Code: `error`, `is_interrupt`, `duration_ms`. Codex has no failure event; derive only if real fixtures show a stable failure signal in `tool_response` |
| `permission.requested` | `PermissionRequest` | `PermissionRequest` | Claude Code's `Notification` (`notification_type: permission_prompt`) fires only after ~6 s of inactivity, so it is **not** the primary signal |
| `turn.stopped` | `Stop` | `Stop` | Both send `last_assistant_message`, `stop_hook_active`; Codex adds `turn_id` |
| `turn.failed` | `StopFailure` | none | Claude Code `error` is a closed enum (`rate_limit`, `overloaded`, `authentication_failed`, …) and can be stored as-is |
| `turn.interrupted` **(new)** | none | `Interrupt` | Codex-only event with `turn_id`. Proposed as a new HAT type (see below) |
| `subagent.started` | `SubagentStart` | `SubagentStart` | Both: `agent_id`, `agent_type` |
| `subagent.stopped` | `SubagentStop` | `SubagentStop` | Codex adds `agent_transcript_path` |
| `context.compacted` | `PostCompact` | `PostCompact` | `trigger`: `manual` or `auto`. `PreCompact` is not needed |

**Waiting for the human (Needs you column):** `PermissionRequest` is immediate
in both agents. Claude Code's `Notification` with `notification_type:
idle_prompt` (about 60 s after a reply with no input) is also registered as a
secondary signal.

**Common fields.** Both agents send `session_id`, `transcript_path` (nullable in
Codex), `cwd`, `hook_event_name` and, on most events, `permission_mode`.
Codex sends `turn_id` on turn-scoped events. Claude Code sends `prompt_id`
(v2.1.196+), which matches the `prompt.id` attribute of its OpenTelemetry
events (see [S4](S4-token-usage.md)). Inside subagents both add `agent_id` and
`agent_type`. **Neither sends a timestamp**, so `hat hook` must stamp
`occurredAt` itself.

### New event type: `turn.interrupted`

Codex reports user interruptions as a distinct `Interrupt` event. Folding it
into `turn.failed` would mix "the API failed" with "the human stopped it",
which the board treats differently (a failed run can go to Dropped; an
interrupted one usually goes back to the human). Adding the type before any
release does not require a schema version bump because no events have been
stored yet (see ADR 0014).

## Configuration files

### Claude Code

| Scope | File | HAT use |
|---|---|---|
| User | `~/.claude/settings.json` | `hat init --scope user` |
| Project, shared | `.claude/settings.json` | **Not used**: HAT hooks contain absolute, machine-specific paths and must not be committed |
| Project, local | `.claude/settings.local.json` | `hat init --scope project` |
| Plugin | `hooks/hooks.json` in a plugin | Alternative under evaluation (ADR 0016) |

Hook entries merge across levels. Handler types: `command`, `http`,
`mcp_tool`, `prompt`, `agent`. Relevant `command` fields:

- `args`: when present, **exec form**: `command` is spawned directly with
  `args` as argv, with no shell on any platform. This removes quoting problems
  with spaces in Windows paths. On Windows, exec form needs a real executable
  (`node.exe`), which matches our use.
- `async: true`: runs in the background without blocking Claude.
- `timeout`, `statusMessage`.

### Codex

- Hooks are read per config layer from `hooks.json` in the layer's config
  folder (for example `~/.codex/hooks.json` for the user layer, and the
  project's `.codex/` folder) **or** from a `[hooks]` table in that layer's
  `config.toml`. Codex warns when both are used in the same layer, so HAT
  always writes `hooks.json`.
- `hooks.json` format: `{ "description"?, "hooks": { "<Event>": [ { "matcher"?,
  "hooks": [ { "type": "command", "command", "commandWindows"?, "timeout"?,
  "async"?, "statusMessage"? } ] } ] } }` (unknown top-level fields are
  rejected: `deny_unknown_fields`).
- `async: true` is honored for every event except `SessionEnd`, which Codex
  runs synchronously.
- **Trust:** user and project hooks run only when trusted. Codex hashes a
  normalized form of each hook definition and compares it with the
  `trusted_hash` stored in the hook state. States: `untrusted`, `trusted`,
  `modified`, `managed`. **Any change to the hook command (for example a new
  Node path after upgrading Node) makes it `modified` and it stops running
  until trusted again.** `hat init` must explain this, and `hat doctor` must
  detect it.
- Admins can force managed-only hooks with `allow_managed_hooks_only` in
  `requirements.toml`; `hat doctor` should report that case.

## Implications for M2

1. Use `command` hooks with `async: true` on both agents. Claude Code: exec
   form (`command` = absolute `node` path, `args` = [hook script, agent,
   event]). Codex: `command` string with quoted paths plus `commandWindows`.
2. Keep the hook command stable across HAT upgrades (point to a stable
   launcher under `~/.hat/`), so Codex trust is not invalidated on every
   update.
3. Stamp `occurredAt` in the hook; order the timeline by
   `(occurredAt, seq)` because async hooks may arrive out of order.
4. Project scope for Claude Code writes `.claude/settings.local.json`.

## Open items

- [x] Real Claude Code 2.1.281 payloads on Linux for SessionStart,
      UserPromptSubmit, PreToolUse, PostToolUse, PostToolUseFailure, Stop,
      SubagentStart, SubagentStop and SessionEnd (`fixtures/claude-code/`).
- [ ] Claude Code: PermissionRequest, Notification, StopFailure, PostCompact;
      captures from macOS and Windows.
- [ ] Codex: real captures (the environment had no OpenAI login).
- [ ] Confirm from a real Codex `PostToolUse` fixture whether a tool failure
      can be derived from `tool_response`.
- [ ] Confirm how a user trusts a hook in the Codex UI, from the official docs.
