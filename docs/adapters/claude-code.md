# Claude Code adapter

Official reference: <https://code.claude.com/docs/en/hooks>. Research and
sources: [spike S1](../spikes/S1-hooks.md). Checked on 2026-09-23.

## Registered hooks (v0.1)

| Native event | HAT event |
|---|---|
| `SessionStart` | `session.started` (+ harness snapshot) |
| `SessionEnd` | `session.ended` |
| `UserPromptSubmit` | `prompt.submitted` |
| `PreToolUse` | `tool.started` |
| `PostToolUse` | `tool.completed` |
| `PostToolUseFailure` | `tool.failed` |
| `PermissionRequest` | `permission.requested` |
| `Notification` (`idle_prompt`) | `permission.requested` (secondary "waiting for you" signal) |
| `Stop` | `turn.stopped` |
| `StopFailure` | `turn.failed` |
| `SubagentStart` / `SubagentStop` | `subagent.started` / `subagent.stopped` |
| `PostCompact` | `context.compacted` |

## Installation

- User scope: `~/.claude/settings.json`. Project scope:
  `.claude/settings.local.json` (never the shared `.claude/settings.json`,
  because HAT's hook commands contain machine-specific absolute paths).
- Each handler: `type: "command"`, exec form (`command` = absolute `node`
  path, `args` = [hook launcher, `claude-code`, `<Event>`]), `async: true`.
  See ADR 0015. Plugin-based installation is proposed in ADR 0016.

## Fixtures

Real, anonymized payloads from Claude Code 2.1.281 on Linux are in
`fixtures/claude-code/` (see its README for what is still missing).
