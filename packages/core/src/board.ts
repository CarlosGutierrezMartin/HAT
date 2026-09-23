import type { BoardColumn } from "./enums.ts";

/** Last meaningful signal of a run, maintained by the store's projections. */
export const RUN_SIGNALS = [
  "active",
  "waiting",
  "stopped",
  "interrupted",
  "failed",
  "ended",
] as const;
export type RunSignal = (typeof RUN_SIGNALS)[number];

export interface BoardTaskState {
  acceptedAt?: string | null;
  droppedAt?: string | null;
  /** Latest run linked to the task, if any. */
  latestRun?: { signal: RunSignal; lastEventAt: string } | null;
}

export interface BoardThresholds {
  /** Minutes without events after which an active run no longer counts as Working. */
  staleAfterMinutes: number;
}

export const DEFAULT_BOARD_THRESHOLDS: BoardThresholds = { staleAfterMinutes: 10 };

/**
 * Derives a task's column (brief §8). Human decisions win; otherwise the
 * latest run's last signal decides. An active run that has gone quiet moves to
 * Needs you, because something (or someone) has to unblock it.
 */
export function boardColumn(
  task: BoardTaskState,
  now: Date,
  thresholds: BoardThresholds = DEFAULT_BOARD_THRESHOLDS,
): BoardColumn {
  if (task.acceptedAt) {
    return "done";
  }
  if (task.droppedAt) {
    return "dropped";
  }
  const run = task.latestRun;
  if (!run) {
    return "backlog";
  }
  switch (run.signal) {
    case "waiting":
      return "needs_you";
    case "failed":
      return "dropped";
    case "stopped":
    case "interrupted":
    case "ended":
      return "review";
    case "active": {
      const idleMs = now.getTime() - Date.parse(run.lastEventAt);
      return idleMs > thresholds.staleAfterMinutes * 60_000 ? "needs_you" : "working";
    }
  }
}
