# Event schema

> Will be generated from (or kept in sync with) `packages/core` in M1. Until
> then, the authoritative draft is [PROJECT_BRIEF.md](PROJECT_BRIEF.md) §9 and
> the enums exported by `@hat/core`.

- Current `schemaVersion`: **1** (`EVENT_SCHEMA_VERSION` in `@hat/core`).
- Event sources: `claude-code`, `codex`, `user`, `hat`.
- v0.1 event types: see `HAT_EVENT_TYPES` in `packages/core/src/index.ts`.
- Incompatible changes bump the version and ship an upcaster (`vN -> vN+1`).
  Stored events are never rewritten.
