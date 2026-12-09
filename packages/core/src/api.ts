import { z } from "zod";
import type { RunSignal } from "./board.ts";
import {
  BOARD_COLUMNS,
  type BoardColumn,
  CAPTURE_LEVELS,
  type CaptureLevel,
  GOAL_STATUSES,
} from "./enums.ts";

/**
 * HTTP API contract (brief §12), shared by the server and the dashboard.
 * Request bodies are Zod schemas; responses are TypeScript types.
 */
const title = z.string().trim().min(1).max(500);

export const createTaskSchema = z.object({
  projectId: z.string().min(1),
  title,
  goalId: z.string().min(1).optional(),
});

export const updateTaskSchema = z
  .object({
    title: title.optional(),
    action: z.enum(["accept", "drop", "reopen"]).optional(),
    reason: z.string().max(500).optional(),
  })
  .refine((v) => v.title !== undefined || v.action !== undefined, "Nothing to update");

export const linkRunSchema = z.object({ runId: z.string().min(1) });

export const createGoalSchema = z.object({
  projectId: z.string().min(1),
  title,
  acceptanceCriteria: z.array(z.string().max(500)).max(50).optional(),
});

export const updateGoalSchema = z.object({
  title: title.optional(),
  acceptanceCriteria: z.array(z.string().max(500)).max(50).optional(),
  status: z.enum(GOAL_STATUSES).optional(),
});

export const settingsSchema = z.object({
  captureLevel: z.enum(CAPTURE_LEVELS).optional(),
  staleAfterMinutes: z.number().int().min(1).max(1440).optional(),
});
export type Settings = z.infer<typeof settingsSchema>;

export interface ApiUsage {
  reports: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheCreationTokens: number;
  reasoningTokens: number;
  agentEstimatedCostMicros: number;
}

export interface ApiRun {
  id: string;
  projectId: string;
  taskId: string;
  source: string;
  sourceVersion: string | null;
  model: string | null;
  harnessSnapshotId: string | null;
  gitBranch: string | null;
  startedAt: string;
  endedAt: string | null;
  lastEventAt: string;
  signal: RunSignal;
  turns: number;
  toolCalls: number;
  toolFailures: number;
  usage: ApiUsage;
}

export interface ApiCard {
  taskId: string;
  title: string | null;
  origin: "auto" | "user";
  goalId: string | null;
  column: BoardColumn;
  attempts: number;
  latestRun: ApiRun | null;
}

export interface ApiBoard {
  projectId: string;
  columns: Record<BoardColumn, ApiCard[]>;
  goals: ApiGoal[];
}

export interface ApiGoal {
  id: string;
  title: string;
  status: string;
  acceptanceCriteria: string[];
}

export interface ApiProject {
  id: string;
  name: string | null;
  firstSeenAt: string;
  lastSeenAt: string;
  runs: number;
  tasks: { total: number; accepted: number; dropped: number };
}

/** A tool failure that keeps coming back, grouped by `failureSignature`. */
export interface ApiFailurePattern {
  signature: string;
  toolName: string;
  /** Masked message, the same for every occurrence. Empty when not captured. */
  pattern: string;
  occurrences: number;
  /** Distinct runs it happened in. */
  runs: number;
  firstSeenAt: string;
  lastSeenAt: string;
  lastRunId: string;
  /** Distinct harness snapshots of those runs. */
  harnessVersions: number;
  /**
   * Whether it happened in a run on the project's current harness snapshot:
   * false means it has not come back since the harness changed. Null when the
   * project has no harness snapshots.
   */
  onCurrentHarness: boolean | null;
}

export interface ApiFailures {
  projectId: string;
  since: string;
  patterns: ApiFailurePattern[];
}

export interface ApiRunDetail {
  run: ApiRun;
  task: { id: string; title: string | null; origin: string } | null;
  metrics: {
    durationMs: number;
    turns: number;
    toolCalls: number;
    toolFailures: number;
    waitingForHumanMs: number;
  };
}

export interface ApiHealth {
  ok: true;
  version: string;
  events: number;
  headHash: string;
}

/** Summary pushed over SSE for every appended event; clients refetch what they show. */
export interface ApiStreamEvent {
  seq: number;
  type: string;
  projectId: string;
  runId?: string;
  taskId?: string;
}

export const EMPTY_COLUMNS = (): Record<BoardColumn, ApiCard[]> =>
  Object.fromEntries(BOARD_COLUMNS.map((c) => [c, []])) as unknown as Record<
    BoardColumn,
    ApiCard[]
  >;

export type { CaptureLevel };
