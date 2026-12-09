/**
 * Closed sets used across HAT. Values are canonical English identifiers; the
 * UI translates them (see @hat/i18n). Never store translated values.
 */

/** Version of the HAT event schema. Incompatible changes bump it and add an upcaster. */
export const EVENT_SCHEMA_VERSION = 1;

/** Who produced an event. */
export const EVENT_SOURCES = ["claude-code", "codex", "user", "hat"] as const;
export type EventSource = (typeof EVENT_SOURCES)[number];

/**
 * Channel an event arrived through (brief v2 §11). Optional on events: events
 * written before it existed came from hooks, the OTLP receiver or the user.
 */
export const CAPTURE_CHANNELS = ["hook", "transcript", "otel", "user", "hat"] as const;
export type CaptureChannel = (typeof CAPTURE_CHANNELS)[number];

/** Agents HAT observes (a subset of the event sources). */
export const AGENT_IDS = ["claude-code", "codex"] as const;
export type AgentId = (typeof AGENT_IDS)[number];

/** Normalized event types (`domain.action`, past tense). */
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
  "turn.interrupted",
  "subagent.started",
  "subagent.stopped",
  "context.compacted",
  "harness.snapshot",
  "instructions.loaded",
  "config.changed",
  "task.created",
  "task.updated",
  "task.accepted",
  "task.dropped",
  "task.reopened",
  "run.linked",
  "goal.created",
  "goal.updated",
  "usage.reported",
] as const;
export type HatEventType = (typeof HAT_EVENT_TYPES)[number];

/** How much of each payload is kept (brief §13). */
export const CAPTURE_LEVELS = ["minimal", "metadata", "full"] as const;
export type CaptureLevel = (typeof CAPTURE_LEVELS)[number];
export const DEFAULT_CAPTURE_LEVEL: CaptureLevel = "metadata";

/** Kanban columns (brief §8). */
export const BOARD_COLUMNS = [
  "backlog",
  "working",
  "needs_you",
  "review",
  "done",
  "dropped",
] as const;
export type BoardColumn = (typeof BOARD_COLUMNS)[number];

/** Goal lifecycle. */
export const GOAL_STATUSES = ["active", "achieved", "abandoned"] as const;
export type GoalStatus = (typeof GOAL_STATUSES)[number];

/** Why HAT thinks the agent is waiting for the human. */
export const WAITING_REASONS = ["permission", "idle"] as const;
export type WaitingReason = (typeof WAITING_REASONS)[number];
