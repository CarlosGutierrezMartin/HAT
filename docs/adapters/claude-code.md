# Claude Code adapter

> Pending spike [S1](../spikes/S1-hooks.md). Nothing here is confirmed yet.

Official reference: <https://code.claude.com/docs/en/hooks>

This page will document, once verified against the official documentation and
real payloads captured in `fixtures/claude-code/`:

- Which native hook events HAT registers and how each maps to a HAT event type.
- Where the hook configuration lives (user and project scope) and how
  `hat init` / `hat uninstall` modify it safely.
- Payload fields HAT reads, with examples from the fixtures.
- Platform notes (macOS, Linux, Windows).
