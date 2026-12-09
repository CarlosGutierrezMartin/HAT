# Manual test guide

[Español](testing.es.md)

Tests to run on a real machine before releasing 0.1.0. Each test has a code
(T1, T2…), steps, what you **should see**, and what to send if it does not
match. The Spanish version is the reference for the current tester.

## How to report

- `T4 ✅` when everything matches, or `T4 ❌` plus what you did, expected and
  saw.
- On any failure, attach: the exact terminal output (pasted as text), the file
  created by `hat doctor --report` (versions, install, checks and recent logs;
  secrets redacted, home paths shortened, no prompts or code), and a
  screenshot for visual problems.
- Send it in chat, or open a GitHub issue with the "Bug report" form.

## Tests

| Code | Test | Expected |
|---|---|---|
| T0 | Node 22.13+, pnpm 12.6, Claude Code and/or Codex | Tools available |
| T1 | `git clone https://github.com/CarlosGutierrezMartin/HAT ~/hat-src && cd ~/hat-src && pnpm install:local` | Five steps with ✓, then the guided setup |
| T2 | In setup: review the exact changes, then Cancel; run `hat status` | "Nothing was changed"; no hooks installed |
| T3 | `hat setup` with the recommended options | Every step ✓, no failed checks, dashboard opens |
| T4 | Restart or log out and in; `hat status` | Server running |
| T5 | New Claude Code session, small task, watch the board | Card goes Working → Review; timeline shows prompt, tools, stop |
| T6 | Ask for an action that needs approval; wait | Card moves to Needs you, back to Working after approving |
| T7 | Codex: `codex login`, `hat setup` with Codex, trust the hooks, small task | Same as T5 for Codex |
| T8 | Keyboard only: Move to… Done; change language, theme, density | Works without a mouse; settings persist |
| T9 | `hat stop`, use an agent 2 min, `hat start --background` | Pending events ingested; nothing lost |
| T10 | `hat verify`; `hat export --output e.jsonl`; `node "$(npm root -g)/@hat-tool/cli/dist/verify-export.mjs" e.jsonl` | Chain intact in both |
| T11 | Fixture capture ([contributing-fixtures.md](contributing-fixtures.md)) | Anonymized payloads for the missing events |
| T12 | Screen-reader pass ([a11y/screen-reader-script.md](a11y/screen-reader-script.md)) with VoiceOver + Safari or NVDA + Firefox | Filled result table |
| T13 | Copy `~/.claude/settings.json`, `hat service uninstall`, `hat uninstall`, `diff` with the copy, `hat setup` again | No differences; reinstall works |

During the dogfooding week, run `hat doctor` once a day and send
`hat doctor --report` whenever it shows `!` or `✗`.
