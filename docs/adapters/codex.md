# Codex adapter

Official reference: <https://developers.openai.com/codex/hooks>. Research and
sources: [spike S1](../spikes/S1-hooks.md), based on the Codex source at
commit `ab021e9f` (2026-09-23).

## Registered hooks (v0.1)

| Native event | HAT event |
|---|---|
| `SessionStart` | `session.started` (+ harness snapshot) |
| `SessionEnd` | `session.ended` |
| `UserPromptSubmit` | `prompt.submitted` |
| `PreToolUse` | `tool.started` |
| `PostToolUse` | `tool.completed` |
| `PermissionRequest` | `permission.requested` |
| `Stop` | `turn.stopped` |
| `Interrupt` | `turn.interrupted` |
| `SubagentStart` / `SubagentStop` | `subagent.started` / `subagent.stopped` |
| `PostCompact` | `context.compacted` |

Codex has no tool-failure or API-failure hook.

## Installation

- HAT writes `hooks.json` in the layer's config folder (user:
  `~/.codex/hooks.json`; project: the repository's `.codex/`), never the
  `[hooks]` table in `config.toml`, because Codex warns when both are used.
- Each handler: `type: "command"`, quoted `command`, `commandWindows` for
  Windows, `async: true` (Codex runs `SessionEnd` synchronously anyway).
- **Trust:** Codex runs user and project hooks only after the user trusts
  them, and marks them `modified` (not run) if the command changes. `hat init`
  explains this and `hat doctor` checks it.

## Contract and fixtures

- Input contracts: [`fixtures/codex/schema/`](../../fixtures/codex/schema/),
  vendored from Codex (Apache-2.0).
- Real, anonymized payloads go in `fixtures/codex/<Event>.json` and must
  validate against those schemas. None captured yet.
