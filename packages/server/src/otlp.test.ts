import { readFileSync } from "node:fs";
import { join } from "node:path";
import { hatEventDraftSchema, monotonicUlid } from "@hat/core";
import { describe, expect, it } from "vitest";
import { usageFromLogs, usageFromTraces } from "./otlp.ts";

const FIXTURES = join(import.meta.dirname, "../../../fixtures/claude-code");
const ctx = {
  newId: monotonicUlid(),
  now: () => new Date("2026-09-23T12:00:00Z"),
  projectFor: (runId: string) => `p-for-${runId}`,
};

describe("usageFromLogs (real Claude Code OTLP export)", () => {
  it("maps api_request records to usage drafts and drops identity attributes", () => {
    const body = JSON.parse(readFileSync(join(FIXTURES, "otlp-logs-api-request.json"), "utf8"));
    const drafts = usageFromLogs(body, ctx);
    expect(drafts).toHaveLength(1);
    const [draft] = drafts;
    expect(hatEventDraftSchema.safeParse(draft).error).toBeUndefined();
    expect(draft).toMatchObject({
      type: "usage.reported",
      source: "claude-code",
      runId: "00000000-0000-4000-8000-000000000001",
      projectId: "p-for-00000000-0000-4000-8000-000000000001",
      payload: {
        inputTokens: 916,
        outputTokens: 12,
        agentEstimatedCostMicros: 976,
        model: "claude-haiku-4-5-20251001",
      },
    });
    expect(JSON.stringify(draft)).not.toMatch(/email|account|organization/);
  });

  it("accepts string-encoded integers and ignores other events", () => {
    const record = (name: string) => ({
      attributes: [
        { key: "event.name", value: { stringValue: name } },
        { key: "session.id", value: { stringValue: "s" } },
        { key: "input_tokens", value: { intValue: "10" } },
        { key: "output_tokens", value: { intValue: "2" } },
      ],
    });
    const body = {
      resourceLogs: [
        { scopeLogs: [{ logRecords: [record("api_request"), record("user_prompt")] }] },
      ],
    };
    const drafts = usageFromLogs(body, ctx);
    expect(drafts.map((d) => d.payload)).toEqual([{ inputTokens: 10, outputTokens: 2 }]);
  });

  it("ignores garbage", () => {
    expect(usageFromLogs(null, ctx)).toEqual([]);
    expect(usageFromLogs({ resourceLogs: [{}] }, ctx)).toEqual([]);
  });
});

describe("usageFromTraces (Codex GenAI attributes)", () => {
  it("maps spans with gen_ai usage", () => {
    const body = {
      resourceSpans: [
        {
          scopeSpans: [
            {
              spans: [
                {
                  endTimeUnixNano: "1790000000000000000",
                  attributes: [
                    { key: "conversation.id", value: { stringValue: "c1" } },
                    { key: "gen_ai.usage.input_tokens", value: { intValue: 100 } },
                    { key: "gen_ai.usage.output_tokens", value: { intValue: 20 } },
                    { key: "codex.usage.reasoning_output_tokens", value: { intValue: 5 } },
                  ],
                },
              ],
            },
          ],
        },
      ],
    };
    const [draft] = usageFromTraces(body, ctx);
    expect(draft).toMatchObject({
      source: "codex",
      runId: "c1",
      payload: { inputTokens: 100, outputTokens: 20, reasoningTokens: 5 },
    });
    expect(hatEventDraftSchema.safeParse(draft).error).toBeUndefined();
  });
});
