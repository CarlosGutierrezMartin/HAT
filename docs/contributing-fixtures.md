# Contributing hook fixtures

HAT's adapters are tested against **real, anonymized** hook payloads
(AGENTS.md, rule 3). This guide shows how to capture them on your machine.
Still missing (see [S1](spikes/S1-hooks.md#open-items)):

- **Claude Code:** `PermissionRequest`, `Notification`, `StopFailure`,
  `PostCompact`, and any event captured on macOS or Windows.
- **Codex:** every event (only schema-conformant synthetic payloads exist).
- **OpenTelemetry:** a Codex OTLP export, to confirm how its
  `conversation.id` relates to the hook `session_id` (S4).

## 1. Turn capture on

Install HAT's hooks as usual (`hat init`), then add this to
`~/.hat/config.json` (create the file if needed):

```json
{ "captureFixtures": true }
```

From now on every hook invocation also saves the untouched payload to
`~/.hat/fixtures/<agent>/<platform>-<event>-<id>.json`. Normal capture keeps
working. **Raw payloads can contain secrets, paths and personal data**: the
folder is private to your user, and `hat doctor` warns while capture is on.

## 2. Trigger the events

Use a throwaway repository. Open a new agent session after changing the
config.

### Claude Code

| Event | How to trigger it |
|---|---|
| `SessionStart`, `UserPromptSubmit`, `PreToolUse`, `PostToolUse`, `Stop`, `SessionEnd` | Start `claude`, ask it to list the files, then exit |
| `PostToolUseFailure` | Ask it to read a file that does not exist |
| `SubagentStart`, `SubagentStop` | Ask it to use a subagent to search the repository |
| `PermissionRequest` | Run in the default permission mode (no bypass) and ask for a shell command that is not pre-approved |
| `Notification` (`permission_prompt`) | Leave that permission prompt unanswered for about 10 s |
| `Notification` (`idle_prompt`) | After a reply, wait about 60 s without typing |
| `PostCompact` | Run `/compact` |
| `StopFailure` | Only happens on API errors (rate limit, overload). Do not force it; save it if it happens |

### Codex

1. Log in (`codex login`) and run `hat init --agent codex`.
2. Codex only runs hooks you trust: review and trust the HAT hooks when Codex
   asks.
3. Start `codex` in the throwaway repository and repeat the prompts above
   (list files, read a missing file, run a command that needs approval,
   interrupt a running turn).

### Token usage (optional)

With `hat start` running, export OpenTelemetry to HAT as described in the
[user guide](user-guide.md) for Claude Code. For Codex, follow the
OpenTelemetry section of the official Codex configuration reference and point
its OTLP/HTTP **JSON** exporter at `http://127.0.0.1:<port>` with the header
`x-hat-token: <contents of ~/.hat/token>`. The receiver drops identity
attributes on ingest.

## 3. Anonymize and review

```sh
hat fixtures anonymize --output ./captured
```

This writes anonymized copies to `./captured/<agent>/` and prints, per agent,
which hook events were captured and which are still missing. It replaces:

- the working and home directories, also inside commands and paths;
- session, tool-use and request IDs, with stable fakes;
- e-mail addresses and identity attributes (`user.email`,
  `user.account_uuid`, `organization.id`, …);
- anything HAT's secret redaction recognizes.

**Read every file before sharing it.** Anonymizing is a helper, not a
guarantee: prompts, file contents and command output are kept as they are.

To anonymize a single file: `hat fixtures anonymize path/to/payload.json`.

## 4. Turn capture off

Set `"captureFixtures": false` (or remove the key) and delete
`~/.hat/fixtures/`.

## 5. Share

Open a pull request that adds the files to `fixtures/<agent>/` and states the
agent version (`claude --version`, `codex --version`) and the operating system.
Maintainers then add adapter tests for them and update S1.
