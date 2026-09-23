---
status: proposed
date: 2026-09-23
---

# Distribute HAT's hooks as agent plugins

## Context and Problem Statement

The brief has `hat init` edit each agent's hook configuration directly (backup, merge, markers, idempotence) and `hat uninstall` revert it. Both agents now support plugins that bundle hooks: Claude Code loads `hooks/hooks.json` from enabled plugins and exposes `${CLAUDE_PLUGIN_ROOT}`; Codex lists `plugin` as a hook source.

## Considered Options

* Edit hook configuration files directly (brief §11)
* Ship HAT as a local plugin per agent and let `hat init` register and enable it through the agent's own commands

## Decision Outcome

Proposed option: "local plugin per agent", with direct editing kept as a fallback.

For Claude Code: `hat init` writes a plugin into a local-directory marketplace under `~/.hat/` (plugins from a local-directory marketplace load in place, so `${CLAUDE_PLUGIN_ROOT}` is stable) and enables it with `claude plugin install` / `enable`. `hat uninstall` calls `claude plugin uninstall`. The user can also toggle HAT from the agent's `/plugin` interface.

For Codex: to be evaluated in M2 against the plugin documentation and source; direct `hooks.json` editing stays the default until then.

**This changes the installation mechanism described in the brief, so it needs maintainer approval before M2.**

### Consequences

* Good, because HAT never rewrites the user's settings files, which removes the riskiest part of `hat init`.
* Good, because enable, disable and uninstall use the agent's native, documented flows.
* Bad, because it depends on each agent's plugin CLI, which changes often.
* Bad, because enterprise policies (`allowManagedHooksOnly`) block plugin hooks unless force-enabled by admins, the same as user hooks.

## More Information

* Anthropic, *Plugins reference*: https://code.claude.com/docs/en/plugins-reference
* Anthropic, *Hooks reference*, hook locations: https://code.claude.com/docs/en/hooks
