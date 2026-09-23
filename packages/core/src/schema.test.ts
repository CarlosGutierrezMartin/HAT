import { describe, expect, it } from "vitest";
import { z } from "zod";
import { HAT_EVENT_TYPES } from "./enums.ts";
import { hatEventDraftSchema, hatEventSchema, payloadSchemas } from "./schema.ts";

const draft = {
  id: "01ARYZ6S41TSV4RRFFQ69G5FAV",
  schemaVersion: 1,
  occurredAt: "2026-09-23T12:00:00.000Z",
  source: "claude-code",
  projectId: "p1",
  runId: "r1",
  type: "tool.failed",
  payload: { toolName: "Bash", error: "Exit code 1", durationMs: 4187, isInterrupt: false },
} as const;

describe("event schema", () => {
  it("defines a payload for every event type", () => {
    expect(Object.keys(payloadSchemas).sort()).toEqual([...HAT_EVENT_TYPES].sort());
  });

  it("accepts a valid draft and narrows the payload by type", () => {
    const parsed = hatEventDraftSchema.parse(draft);
    if (parsed.type !== "tool.failed") {
      throw new Error("unexpected type");
    }
    expect(parsed.payload.toolName).toBe("Bash");
  });

  it("rejects payloads that do not match their type", () => {
    expect(hatEventDraftSchema.safeParse({ ...draft, type: "turn.failed" }).success).toBe(false);
  });

  it("rejects unknown types, bad IDs and non-UTC timestamps", () => {
    expect(hatEventDraftSchema.safeParse({ ...draft, type: "tool.exploded" }).success).toBe(false);
    expect(hatEventDraftSchema.safeParse({ ...draft, id: "not-a-ulid" }).success).toBe(false);
    expect(
      hatEventDraftSchema.safeParse({ ...draft, occurredAt: "2026-09-23T14:00:00+02:00" }).success,
    ).toBe(false);
  });

  it("requires storage fields on stored events", () => {
    expect(hatEventSchema.safeParse(draft).success).toBe(false);
    const stored = {
      ...draft,
      seq: 1,
      receivedAt: "2026-09-23T12:00:00.100Z",
      prevHash: "0".repeat(64),
      hash: "a".repeat(64),
    };
    expect(hatEventSchema.safeParse(stored).success).toBe(true);
  });

  it("keeps docs/event-schema.json in sync (run `pnpm test -u` to update)", async () => {
    const jsonSchema = z.toJSONSchema(hatEventSchema, { target: "draft-2020-12" });
    await expect(`${JSON.stringify(jsonSchema, null, 2)}\n`).toMatchFileSnapshot(
      "../../../docs/event-schema.json",
    );
  });
});
