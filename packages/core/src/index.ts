/**
 * Version of the HAT event schema. Any incompatible change increments it and
 * ships an upcaster (`vN -> vN+1`). Stored events are never rewritten.
 */
export const EVENT_SCHEMA_VERSION = 1;

/** Who produced an event. Canonical English values; translated only in the UI. */
export const EVENT_SOURCES = ["claude-code", "codex", "user", "hat"] as const;
export type EventSource = (typeof EVENT_SOURCES)[number];

/**
 * Normalized event types for v0.1 (`domain.action`, past tense).
 * M1 wraps these in Zod schemas with a discriminated union per type.
 */
export const HAT_EVENT_TYPES = [
  "session.started",
  "session.ended",
  "prompt.submitted",
  "tool.started",
  "tool.completed",
  "tool.failed",
  "permission.requested",
  "turn.stopped",
  "turn.failed",
  "subagent.started",
  "subagent.stopped",
  "context.compacted",
  "harness.snapshot",
  "task.created",
  "task.updated",
  "task.accepted",
  "task.dropped",
  "run.linked",
  "goal.created",
  "goal.updated",
] as const;
export type HatEventType = (typeof HAT_EVENT_TYPES)[number];
