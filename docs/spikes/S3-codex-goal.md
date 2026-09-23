# S3: Codex `/goal` state

- **Status:** Partially done. Conclusion for v0.1: goals stay manual.
- **Date checked:** 2026-09-23
- **Question:** How can HAT detect the state of a Codex `/goal` (pursuing,
  paused, achieved, unmet, budget-limited)?

## Sources

- Codex hook input schemas at commit `ab021e9f` (vendored in
  [`fixtures/codex/schema/`](../../fixtures/codex/schema/)).
- The official page *Codex app commands*
  (https://developers.openai.com/codex/app/commands) could not be reached
  from the research environment.

## Findings

- None of the 12 Codex hook input schemas (`SessionStart`, `SessionEnd`,
  `UserPromptSubmit`, `PreToolUse`, `PermissionRequest`, `PostToolUse`,
  `PreCompact`, `PostCompact`, `SubagentStart`, `SubagentStop`, `Stop`,
  `Interrupt`) has a goal field. **Hooks do not expose goal state.**
- A goal set by typing `/goal …` might be visible in `UserPromptSubmit.prompt`
  if Codex passes slash commands through that hook. This is **unverified** and
  must be checked with a real fixture before relying on it.
- Transcripts (`transcript_path`) are not a documented format and may change.

## Conclusion

- v0.1: goals are created and updated manually in HAT, as the brief already
  allows.
- Follow-up: capture a `UserPromptSubmit` fixture for `/goal` (S1 open
  items) and read the official commands page. If goal state still is not
  exposed, it waits for the v0.3 self-report.
