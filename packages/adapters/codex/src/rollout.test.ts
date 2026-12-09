import { readFileSync } from "node:fs";
import { join } from "node:path";
import { hatEventDraftSchema } from "@hat/core";
import type { TranscriptOptions } from "@hat/core/transcript";
import { describe, expect, it } from "vitest";
import { CODEX_ROLLOUT_PARSER_VERSION, codexToolFailed, parseCodexRollout } from "./rollout.ts";

const DIR = join(import.meta.dirname, "../../../../fixtures/codex/rollouts");
const read = (path: string) => readFileSync(join(DIR, path), "utf8");
const options: TranscriptOptions = {
  captureLevel: "metadata",
  resolveProject: () => ({ projectId: "p_test", projectName: "project" }),
};
const counts = (types: readonly string[]) =>
  types.reduce<Record<string, number>>((acc, t) => {
    acc[t] = (acc[t] ?? 0) + 1;
    return acc;
  }, {});

describe("Codex rollout import (real fixtures)", () => {
  it.each([
    [
      "0.136.0/rollout.jsonl",
      "0.136.0-alpha.2",
      39,
      {
        "session.started": 1,
        "prompt.submitted": 1,
        "tool.started": 8,
        "tool.completed": 8,
        "usage.reported": 4,
        "turn.stopped": 1,
      },
    ],
    [
      "0.154.0/rollout.jsonl",
      "0.154.0",
      93,
      {
        "session.started": 1,
        "prompt.submitted": 3,
        "tool.started": 7,
        "tool.completed": 7,
        "turn.interrupted": 1,
        "usage.reported": 9,
        "turn.stopped": 2,
      },
    ],
  ])("maps %s without drift", (file, version, records, expected) => {
    const result = parseCodexRollout(read(file), options);
    expect(result?.agent).toBe("codex");
    expect(result?.agentVersion).toBe(version);
    expect(result?.parserVersion).toBe(CODEX_ROLLOUT_PARSER_VERSION);
    expect(result?.stats).toEqual({ records, malformed: 0, unknown: {} });
    expect(counts(result?.drafts.map((d) => d.type) ?? [])).toEqual(expected);
    for (const draft of result?.drafts ?? []) {
      expect(hatEventDraftSchema.safeParse(draft).error).toBeUndefined();
      expect(draft.capture).toBe("transcript");
      expect(draft.source).toBe("codex");
    }
  });

  it("reads tokens from token_count events before 0.153 and from usage records after", () => {
    const old = parseCodexRollout(read("0.136.0/rollout.jsonl"), options);
    const recent = parseCodexRollout(read("0.154.0/rollout.jsonl"), options);
    const first = (r: typeof old) => r?.drafts.find((d) => d.type === "usage.reported")?.payload;
    expect(first(old)).toMatchObject({ inputTokens: 27652, outputTokens: 285 });
    expect(first(old)).not.toHaveProperty("requestId");
    expect(first(recent)).toMatchObject({ inputTokens: 24940, outputTokens: 181 });
    expect(first(recent)).toHaveProperty("requestId");
  });

  it("turns a subagent rollout into a start/stop pair on its parent run", () => {
    const result = parseCodexRollout(read("0.156.1/subagent-rollout.jsonl"), options);
    expect(result?.parentRunId).toBeDefined();
    expect(result?.runId).toBe(result?.parentRunId);
    expect(result?.drafts.map((d) => d.type)).toEqual(["subagent.started", "subagent.stopped"]);
  });

  it("is idempotent: the same file always yields the same event IDs", () => {
    const text = read("0.154.0/rollout.jsonl");
    const a = parseCodexRollout(text, options)?.drafts.map((d) => d.id) ?? [];
    const b = parseCodexRollout(text, options)?.drafts.map((d) => d.id) ?? [];
    expect(b).toEqual(a);
    expect(new Set(a).size).toBe(a.length);
  });

  it("counts records it does not know instead of failing", () => {
    const text = `${read("0.136.0/rollout.jsonl")}{"type":"brand_new","timestamp":"2026-01-01T00:00:00.000Z","payload":{}}\n{oops\n`;
    const result = parseCodexRollout(text, options);
    expect(result?.stats.malformed).toBe(1);
    expect(Object.keys(result?.stats.unknown ?? {})).toHaveLength(1);
  });

  it("derives failed tool calls from the result text, as Codex writes it", () => {
    // Shapes seen in Codex 0.107 to 0.167 (exec_command, apply_patch, exec, older JSON output).
    expect(
      codexToolFailed(
        "Chunk ID: 1\nWall time: 0.2 seconds\nProcess exited with code 1\nOutput:\nboom",
      ),
    ).toBe(true);
    expect(codexToolFailed("Process exited with code 0\nOutput:\nok")).toBe(false);
    expect(codexToolFailed("Exit code: 2\nWall time: 0 seconds\nOutput:\nerror")).toBe(true);
    expect(codexToolFailed([{ type: "input_text", text: "Script failed\nError: x" }])).toBe(true);
    expect(codexToolFailed([{ type: "input_text", text: "Script completed\nok" }])).toBe(false);
    expect(codexToolFailed('{"output":"x","metadata":{"exit_code":127}}')).toBe(true);
    expect(codexToolFailed('{"output":"x","metadata":{"exit_code":0}}')).toBe(false);
    expect(codexToolFailed("the word Exit code: 1 mid-line is not a status")).toBe(false);
    expect(codexToolFailed(undefined)).toBe(false);
  });

  it("returns null for a file without session_meta", () => {
    expect(parseCodexRollout("", options)).toBeNull();
  });
});
