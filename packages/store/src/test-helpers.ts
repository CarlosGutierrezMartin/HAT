import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type HatEventDraft, type HatEventType, monotonicUlid, type PayloadOf } from "@hat/core";

const nextId = monotonicUlid();

/** Builds a valid draft; `minute` sets occurredAt relative to a fixed base time. */
export function draft<T extends HatEventType>(
  type: T,
  payload: PayloadOf<T>,
  extra: Partial<Omit<HatEventDraft, "type" | "payload">> & { minute?: number } = {},
): HatEventDraft {
  const { minute = 0, ...rest } = extra;
  const occurredAt = new Date(Date.UTC(2026, 8, 23, 12, minute)).toISOString();
  return {
    id: nextId(),
    schemaVersion: 1,
    occurredAt,
    source: "claude-code",
    projectId: "project-1",
    runId: "run-1",
    ...rest,
    type,
    payload,
  } as HatEventDraft;
}

/** Creates a temporary directory and returns it with a cleanup function. */
export function tempDir(): { dir: string; cleanup: () => void } {
  const dir = mkdtempSync(join(tmpdir(), "hat-store-"));
  return { dir, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}
