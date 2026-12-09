import { readFileSync } from "node:fs";
import { join } from "node:path";
import { hatEventDraftSchema } from "@hat/core";
import type { TranscriptOptions } from "@hat/core/transcript";
import { describe, expect, it } from "vitest";
import {
  CLAUDE_TRANSCRIPT_PARSER_VERSION,
  type ClaudeSubagentFile,
  parseClaudeTranscript,
} from "./transcript.ts";

const DIR = join(import.meta.dirname, "../../../../fixtures/claude-code/transcripts/2.1.321");
const read = (...parts: string[]) => readFileSync(join(DIR, ...parts), "utf8");
const session = read("session.jsonl");
const subagent = (
  meta: unknown = JSON.parse(read("session/subagents/agent-fixture01.meta.json")),
) =>
  [
    { agentId: "fixture01", meta, text: read("session/subagents/agent-fixture01.jsonl") },
  ] satisfies ClaudeSubagentFile[];
const options: TranscriptOptions = {
  captureLevel: "metadata",
  resolveProject: () => ({ projectId: "p_test", projectName: "project" }),
};
const counts = (types: readonly string[]) =>
  types.reduce<Record<string, number>>((acc, t) => {
    acc[t] = (acc[t] ?? 0) + 1;
    return acc;
  }, {});

describe("Claude Code transcript import (fixture 2.1.321)", () => {
  const result = parseClaudeTranscript(session, options, subagent());

  it("reads every record without drift", () => {
    expect(result).not.toBeNull();
    expect(result?.stats).toEqual({ records: 400, malformed: 0, unknown: {} });
    expect(result?.agent).toBe("claude-code");
    expect(result?.agentVersion).toBe("2.1.321");
    expect(result?.parserVersion).toBe(CLAUDE_TRANSCRIPT_PARSER_VERSION);
  });

  it("maps the session to the expected events", () => {
    expect(counts(result?.drafts.map((d) => d.type) ?? [])).toEqual({
      "session.started": 1,
      "instructions.loaded": 1,
      "prompt.submitted": 5,
      "tool.started": 46,
      "tool.completed": 42,
      "tool.failed": 3,
      "usage.reported": 47,
      "turn.stopped": 5,
      "subagent.started": 1,
      "subagent.stopped": 1,
    });
  });

  it("produces valid drafts tagged as transcript capture, in time order", () => {
    const drafts = result?.drafts ?? [];
    expect(drafts[0]?.type).toBe("session.started");
    for (const draft of drafts) {
      expect(hatEventDraftSchema.safeParse(draft).error).toBeUndefined();
      expect(draft.capture).toBe("transcript");
      expect(draft.source).toBe("claude-code");
      expect(draft.projectId).toBe("p_test");
    }
    const times = drafts.map((d) => d.occurredAt);
    expect([...times].sort()).toEqual(times);
  });

  it("is idempotent: the same file always yields the same event IDs", () => {
    const again = parseClaudeTranscript(session, options, subagent());
    const ids = result?.drafts.map((d) => d.id) ?? [];
    expect(again?.drafts.map((d) => d.id)).toEqual(ids);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("keeps the subagent type from its meta file", () => {
    const started = result?.drafts.find((d) => d.type === "subagent.started");
    expect(started?.payload).toMatchObject({ agentId: "fixture01", agentType: "web-fetch" });
  });

  it("does not close a subagent that has not finished", () => {
    const open = parseClaudeTranscript(session, options, subagent({ finished: false }));
    expect(open?.drafts.some((d) => d.type === "subagent.started")).toBe(true);
    expect(open?.drafts.some((d) => d.type === "subagent.stopped")).toBe(false);
  });

  it("counts records it does not know instead of failing", () => {
    const extra = [
      '{"type":"brand-new-record","sessionId":"x","timestamp":"2026-01-01T00:00:00.000Z"}',
      "not json",
    ].join("\n");
    const drifted = parseClaudeTranscript(`${session}${extra}\n`, options);
    expect(drifted?.stats.malformed).toBe(1);
    expect(drifted?.stats.unknown).toEqual({ "brand-new-record": 1 });
  });

  it("maps compactions and ignores retried API errors (records seen in 2.1.335)", () => {
    const records = readFileSync(join(DIR, "../2.1.335/system-records.jsonl"), "utf8");
    const result = parseClaudeTranscript(`${session}${records}`, options);
    expect(result?.stats.unknown).toEqual({});
    const compacted = result?.drafts.filter((d) => d.type === "context.compacted") ?? [];
    expect(compacted).toHaveLength(1);
    expect(compacted[0]?.payload).toEqual({ trigger: "auto" });
    expect(compacted[0]?.runId).toBe(result?.runId);
  });

  it("returns null for a file without a session", () => {
    expect(parseClaudeTranscript("", options)).toBeNull();
    expect(parseClaudeTranscript('{"type":"summary"}\n', options)).toBeNull();
  });
});
