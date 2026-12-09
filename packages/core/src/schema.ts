import { z } from "zod";
import {
  CAPTURE_CHANNELS,
  CAPTURE_LEVELS,
  EVENT_SCHEMA_VERSION,
  EVENT_SOURCES,
  GOAL_STATUSES,
  type HatEventType,
  WAITING_REASONS,
} from "./enums.ts";
import { ULID_PATTERN } from "./ulid.ts";

/**
 * Event schema v1 (brief §9, ADR 0014, ADR 0018).
 *
 * Payloads are HAT's own normalized shapes, not the agents' hook fields.
 * Adapters map native payloads onto them. Content fields (`prompt`, `input`,
 * `output`, `error`, `message`) are subject to the capture level.
 */

const ulidSchema = z.string().regex(ULID_PATTERN, "Expected a ULID");
const isoDate = z.iso.datetime({ offset: false });
const count = z.number().int().nonnegative();
const shortText = z.string().max(500);
const hashHex = z.string().regex(/^[0-9a-f]{64}$/, "Expected a sha256 hex digest");

export const gitInfoSchema = z.object({
  branch: z.string().optional(),
  headSha: z.string().optional(),
});

const toolRef = {
  toolUseId: z.string().optional(),
  toolName: z.string(),
};

export const payloadSchemas = {
  "session.started": z.object({
    trigger: z.enum(["startup", "resume", "clear", "compact", "fork"]).optional(),
    model: z.string().optional(),
    permissionMode: z.string().optional(),
    cwd: z.string().optional(),
    /** Display name of the project, derived from the Git remote or folder name. */
    projectName: shortText.optional(),
    harnessSnapshotId: hashHex.optional(),
  }),
  "session.ended": z.object({
    reason: shortText.optional(),
  }),
  "prompt.submitted": z.object({
    promptId: z.string().optional(),
    turnId: z.string().optional(),
    prompt: z.string().optional(),
    promptLength: count.optional(),
  }),
  "tool.started": z.object({
    ...toolRef,
    input: z.unknown().optional(),
  }),
  "tool.completed": z.object({
    ...toolRef,
    durationMs: count.optional(),
    output: z.unknown().optional(),
  }),
  "tool.failed": z.object({
    ...toolRef,
    durationMs: count.optional(),
    isInterrupt: z.boolean().optional(),
    error: z.string().optional(),
  }),
  "permission.requested": z.object({
    reason: z.enum(WAITING_REASONS),
    toolName: z.string().optional(),
  }),
  "turn.stopped": z.object({
    turnId: z.string().optional(),
    message: z.string().optional(),
  }),
  "turn.failed": z.object({
    turnId: z.string().optional(),
    /** The agent's own error category, for example Claude Code's `rate_limit`. */
    errorType: shortText,
    error: z.string().optional(),
  }),
  "turn.interrupted": z.object({
    turnId: z.string().optional(),
  }),
  "subagent.started": z.object({
    agentId: z.string(),
    agentType: z.string().optional(),
  }),
  "subagent.stopped": z.object({
    agentId: z.string(),
    agentType: z.string().optional(),
    message: z.string().optional(),
  }),
  "context.compacted": z.object({
    trigger: z.enum(["manual", "auto"]).optional(),
  }),
  "harness.snapshot": z.object({
    snapshotId: hashHex,
    agentVersion: z.string().optional(),
    model: z.string().optional(),
    files: z.array(
      z.object({
        path: z.string(),
        sha256: hashHex,
        size: count,
      }),
    ),
  }),
  /**
   * Instruction files the agent actually loaded into context (brief v2 §20:
   * the effective harness, as opposed to the files present on disk). Paths are
   * relative to the project root, or start with `~/` for files in the user's
   * home; anything else keeps only its file name.
   */
  "instructions.loaded": z.object({
    files: z
      .array(
        z.object({
          path: z.string().max(1000),
          /** Claude Code `memory_type`: User, Project, Local or Managed. */
          memoryType: shortText.optional(),
          /** Claude Code `load_reason`, for example `session_start` or `path_glob_match`. */
          loadReason: shortText.optional(),
          sha256: hashHex.optional(),
          size: count.optional(),
        }),
      )
      .max(500),
  }),
  /** A configuration source changed during a session (Claude Code `ConfigChange`). */
  "config.changed": z.object({
    /** For example `user_settings`, `project_settings` or `skills`. */
    source: shortText,
    path: z.string().max(1000).optional(),
  }),
  "task.created": z.object({
    title: shortText,
  }),
  "task.updated": z.object({
    title: shortText,
  }),
  "task.accepted": z.object({}),
  "task.dropped": z.object({
    reason: shortText.optional(),
  }),
  "task.reopened": z.object({}),
  "run.linked": z.object({}),
  "goal.created": z.object({
    title: shortText,
    acceptanceCriteria: z.array(shortText).max(50).optional(),
  }),
  "goal.updated": z.object({
    title: shortText.optional(),
    acceptanceCriteria: z.array(shortText).max(50).optional(),
    status: z.enum(GOAL_STATUSES).optional(),
  }),
  "usage.reported": z.object({
    /** Model that served the request, as reported by the agent. */
    model: z.string().optional(),
    promptId: z.string().optional(),
    requestId: z.string().optional(),
    inputTokens: count,
    outputTokens: count,
    cacheReadTokens: count.optional(),
    cacheCreationTokens: count.optional(),
    reasoningTokens: count.optional(),
    durationMs: count.optional(),
    /** Cost estimated by the agent, in millionths of a US dollar. Never a HAT fact. */
    agentEstimatedCostMicros: count.optional(),
  }),
} as const satisfies Record<HatEventType, z.ZodType>;

export type PayloadOf<T extends HatEventType> = z.infer<(typeof payloadSchemas)[T]>;

/** Fields every event carries before the server stores it. */
const draftBase = {
  /** Generated at capture time, so replaying the spool is idempotent. */
  id: ulidSchema,
  schemaVersion: z.literal(EVENT_SCHEMA_VERSION),
  occurredAt: isoDate,
  source: z.enum(EVENT_SOURCES),
  sourceVersion: z.string().optional(),
  projectId: z.string().min(1),
  runId: z.string().min(1).optional(),
  taskId: z.string().min(1).optional(),
  goalId: z.string().min(1).optional(),
  git: gitInfoSchema.optional(),
  captureLevel: z.enum(CAPTURE_LEVELS).optional(),
  /** How the event reached HAT (ADR 0028). Absent on events from before 0.1.0. */
  capture: z.enum(CAPTURE_CHANNELS).optional(),
  raw: z.unknown().optional(),
};

/** Fields the server adds when appending to the log. */
const storedExtras = {
  seq: z.number().int().positive(),
  receivedAt: isoDate,
  prevHash: hashHex,
  hash: hashHex,
};

type PayloadSchemas = typeof payloadSchemas;

function variants<Extra extends z.core.$ZodLooseShape>(extra: Extra) {
  return (Object.keys(payloadSchemas) as HatEventType[]).map((type) =>
    z.object({
      ...draftBase,
      ...extra,
      type: z.literal(type),
      payload: payloadSchemas[type],
    }),
  ) as unknown as [Variant<HatEventType, Extra>, ...Variant<HatEventType, Extra>[]];
}

type Variant<T extends HatEventType, Extra extends z.core.$ZodLooseShape> = T extends HatEventType
  ? z.ZodObject<typeof draftBase & Extra & { type: z.ZodLiteral<T>; payload: PayloadSchemas[T] }>
  : never;

/** An event as produced by adapters and user actions, before storage. */
export const hatEventDraftSchema = z.discriminatedUnion("type", variants({}));
export type HatEventDraft = z.infer<typeof hatEventDraftSchema>;

/** An event as stored in, and exported from, the log. */
export const hatEventSchema = z.discriminatedUnion("type", variants(storedExtras));
export type HatEvent = z.infer<typeof hatEventSchema>;
