# Codex hook input schemas (vendored)

JSON Schemas for the stdin payload of each Codex command hook, copied verbatim
from the Codex repository:

- Source: https://github.com/openai/codex/tree/ab021e9f137c9daacf6ae06a495f3c7d6199fab2/codex-rs/hooks/schema/generated
- Commit: `ab021e9f137c9daacf6ae06a495f3c7d6199fab2` (2026-09-23)
- License: Apache License 2.0, Copyright 2025 OpenAI (see the Codex
  repository's `LICENSE` and `NOTICE`).

These are **contracts**, not captured payloads: the Codex adapter's tests
validate real fixtures (in `fixtures/codex/`) against them. To refresh, copy
the `*.command.input.schema.json` files from a newer Codex commit and update
the SHA above.
