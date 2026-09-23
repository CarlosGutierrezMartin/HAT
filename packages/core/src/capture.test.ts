import { describe, expect, it } from "vitest";
import { applyCaptureLevel, METADATA_TEXT_LIMIT, truncate } from "./capture.ts";
import type { HatEventDraft } from "./schema.ts";

const base = {
  id: "01ARYZ6S41TSV4RRFFQ69G5FAV",
  schemaVersion: 1 as const,
  occurredAt: "2026-09-23T12:00:00.000Z",
  source: "claude-code" as const,
  projectId: "p",
  runId: "r",
};

const toolStarted: HatEventDraft = {
  ...base,
  type: "tool.started",
  payload: {
    toolName: "Write",
    input: { file_path: "/p/src/a.ts", content: "secret source code" },
  },
  raw: { anything: true },
};

const toolCompleted: HatEventDraft = {
  ...base,
  type: "tool.completed",
  payload: {
    toolName: "Bash",
    output: { stdout: "x".repeat(1000), stderr: "", interrupted: false, isImage: false },
  },
};

describe("applyCaptureLevel", () => {
  it("keeps everything at full", () => {
    expect(applyCaptureLevel(toolStarted, "full")).toEqual({
      ...toolStarted,
      captureLevel: "full",
    });
  });

  it("keeps paths but not file contents at metadata, and drops raw", () => {
    const result = applyCaptureLevel(toolStarted, "metadata");
    expect(result.payload).toEqual({ toolName: "Write", input: { file_path: "/p/src/a.ts" } });
    expect(result).not.toHaveProperty("raw");
    expect(result.captureLevel).toBe("metadata");
  });

  it("truncates outputs at metadata", () => {
    const result = applyCaptureLevel(toolCompleted, "metadata");
    const output = (result.payload as { output: { stdout: string; interrupted: boolean } }).output;
    expect(output.stdout).toHaveLength(METADATA_TEXT_LIMIT);
    expect(output.interrupted).toBe(false);
    expect(output).not.toHaveProperty("isImage");
  });

  it("joins array commands (Codex) at metadata", () => {
    const draft = {
      ...toolStarted,
      payload: { toolName: "shell", input: { command: ["npm", "test"] } },
    };
    expect(applyCaptureLevel(draft, "metadata").payload).toEqual({
      toolName: "shell",
      input: { command: "npm test" },
    });
  });

  it("drops all content at minimal", () => {
    expect(applyCaptureLevel(toolStarted, "minimal").payload).toEqual({ toolName: "Write" });
    const prompt: HatEventDraft = {
      ...base,
      type: "prompt.submitted",
      payload: { prompt: "hi", promptLength: 2 },
    };
    expect(applyCaptureLevel(prompt, "minimal").payload).toEqual({ promptLength: 2 });
  });
});

describe("truncate", () => {
  it("does not split surrogate pairs", () => {
    const text = `${"a".repeat(8)}😀tail`;
    const out = truncate(text, 10);
    expect(out.endsWith("…")).toBe(true);
    expect(out).not.toMatch(/\ud83d…$/);
  });
});
