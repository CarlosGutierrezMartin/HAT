---
status: accepted
date: 2026-09-23
---

# Distribute HAT's hooks as agent plugins

## Context and Problem Statement

The brief has `hat init` edit each agent's hook configuration directly (backup, merge, markers, idempotence) and `hat uninstall` revert it. Both agents now support plugins that bundle hooks: Claude Code loads `hooks/hooks.json` from enabled plugins and exposes `${CLAUDE_PLUGIN_ROOT}`; Codex lists `plugin` as a hook source.

## Considered Options

* Edit hook configuration files directly (brief §11)
* Ship HAT as a local plugin per agent and let `hat init` register and enable it through the agent's own commands

## Decision Outcome

Chosen option: "local plugin per agent", with direct editing kept as a fallback.

For Claude Code: `hat init` writes a plugin into a local-directory marketplace under `~/.hat/` (plugins from a local-directory marketplace load in place, so `${CLAUDE_PLUGIN_ROOT}` is stable) and enables it with `claude plugin install` / `enable`. `hat uninstall` calls `claude plugin uninstall`. The user can also toggle HAT from the agent's `/plugin` interface.

For Codex: to be evaluated in M2 against the plugin documentation and source; direct `hooks.json` editing stays the default until then.


### Consequences

* Good, because HAT never rewrites the user's settings files, which removes the riskiest part of `hat init`.
* Good, because enable, disable and uninstall use the agent's native, documented flows.
* Bad, because it depends on each agent's plugin CLI, which changes often.
* Bad, because enterprise policies (`allowManagedHooksOnly`) block plugin hooks unless force-enabled by admins, the same as user hooks.

## More Information

* Anthropic, *Plugins reference*: https://code.claude.com/docs/en/plugins-reference
* Anthropic, *Hooks reference*, hook locations: https://code.claude.com/docs/en/hooks

## Validation (2026-09-23)

Approved by the maintainer. Tested with Claude Code 2.1.281 in an isolated
`CLAUDE_CONFIG_DIR`: `claude plugin marketplace add <dir>` plus
`claude plugin install hat@hat-local --scope user` only add
`extraKnownMarketplaces.hat-local` and `enabledPlugins["hat@hat-local"]` to
`settings.json`; `claude plugin uninstall` plus `claude plugin marketplace
remove` leave those two keys as empty objects, which HAT removes when they did
not exist before installation. Direct editing of `settings.json` remains the
fallback when the `claude` executable is not on `PATH`. Codex keeps direct
`hooks.json` editing.
