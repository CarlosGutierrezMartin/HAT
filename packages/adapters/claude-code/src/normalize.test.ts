import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { hatEventDraftSchema, monotonicUlid } from "@hat/core";
import type { CaptureContext } from "@hat/core/adapter";
import { describe, expect, it } from "vitest";
import { HOOK_EVENTS, normalize } from "./normalize.ts";

const FIXTURES = join(import.meta.dirname, "../../../../fixtures/claude-code");
const load = (name: string) => JSON.parse(readFileSync(join(FIXTURES, `${name}.json`), "utf8"));

const ctx = (captureLevel: CaptureContext["captureLevel"] = "metadata"): CaptureContext => ({
  occurredAt: "2026-09-23T12:00:00.000Z",
  projectId: "p_test",
  projectName: "project",
  git: { branch: "main", headSha: "abc" },
  captureLevel,
  newId: monotonicUlid(),
});

const hookFixtures = readdirSync(FIXTURES)
  .filter((f) => /^[A-Z]\w+\.json$/.test(f))
  .map((f) => f.replace(".json", ""));

describe("Claude Code normalization (real fixtures)", () => {
  it("has a fixture for most registered hooks", () => {
    expect(hookFixtures.length).toBeGreaterThanOrEqual(9);
    for (const name of hookFixtures) {
      expect(HOOK_EVENTS).toContain(name);
    }
  });

  it.each(hookFixtures)("normalizes %s into a valid draft", (name) => {
    const drafts = normalize(name, load(name), ctx());
    expect(drafts).toHaveLength(1);
    for (const draft of drafts) {
      expect(hatEventDraftSchema.safeParse(draft).error).toBeUndefined();
      expect(draft.runId).toBe("00000000-0000-4000-8000-000000000001");
      expect(draft.source).toBe("claude-code");
    }
  });

  it("maps the key fields", () => {
    const [failed] = normalize("PostToolUseFailure", load("PostToolUseFailure"), ctx());
    expect(failed).toMatchObject({
      type: "tool.failed",
      payload: { toolName: "Bash", isInterrupt: false, durationMs: 365 },
    });
    const [completed] = normalize("PostToolUse", load("PostToolUse"), ctx());
    expect(completed?.payload).toMatchObject({ toolName: "Bash", durationMs: 2063 });
    const [started] = normalize("SessionStart", load("SessionStart"), ctx());
    expect(started?.payload).toMatchObject({ trigger: "startup", projectName: "project" });
    const [sub] = normalize("SubagentStart", load("SubagentStart"), ctx());
    expect(sub?.payload).toEqual({ agentId: "a0000000000000001", agentType: "Explore" });
  });

  it("keeps the raw payload only at the full capture level", () => {
    expect(normalize("Stop", load("Stop"), ctx("metadata"))[0]).not.toHaveProperty("raw");
    expect(normalize("Stop", load("Stop"), ctx("full"))[0]).toHaveProperty("raw");
  });

  it("maps documented events without fixtures yet", () => {
    const base = { session_id: "s1", cwd: "/x" };
    expect(
      normalize("Notification", { ...base, notification_type: "idle_prompt" }, ctx())[0]?.payload,
    ).toEqual({
      reason: "idle",
    });
    expect(
      normalize("Notification", { ...base, notification_type: "permission_prompt" }, ctx()),
    ).toEqual([]);
    expect(
      normalize("StopFailure", { ...base, error: "rate_limit", error_details: "429" }, ctx())[0]
        ?.payload,
    ).toEqual({ errorType: "rate_limit", error: "429" });
    expect(normalize("PermissionRequest", { ...base, tool_name: "Bash" }, ctx())[0]?.type).toBe(
      "permission.requested",
    );
    expect(normalize("PostCompact", { ...base, trigger: "auto" }, ctx())[0]?.payload).toEqual({
      trigger: "auto",
    });
  });

  it("records the effective harness: loaded instructions and config changes", () => {
    // Fields from https://code.claude.com/docs/en/hooks (InstructionsLoaded, ConfigChange).
    const where = { ...ctx(), projectRoot: "/repo", homeDir: "/home/me" };
    const base = { session_id: "s1", cwd: "/repo" };
    expect(
      normalize(
        "InstructionsLoaded",
        {
          ...base,
          file_path: "/repo/packages/web/CLAUDE.md",
          memory_type: "Project",
          load_reason: "nested_traversal",
        },
        where,
      )[0],
    ).toMatchObject({
      type: "instructions.loaded",
      payload: {
        files: [
          { path: "packages/web/CLAUDE.md", memoryType: "Project", loadReason: "nested_traversal" },
        ],
      },
    });
    expect(
      normalize(
        "InstructionsLoaded",
        { ...base, file_path: "/home/me/.claude/CLAUDE.md" },
        where,
      )[0]?.payload,
    ).toEqual({ files: [{ path: "~/.claude/CLAUDE.md" }] });
    expect(normalize("InstructionsLoaded", base, where)).toEqual([]);

    expect(
      normalize(
        "ConfigChange",
        { ...base, source: "project_settings", file_path: "/repo/.claude/settings.json" },
        where,
      )[0],
    ).toMatchObject({
      type: "config.changed",
      payload: { source: "project_settings", path: ".claude/settings.json" },
    });
    expect(normalize("ConfigChange", base, where)[0]?.payload).toEqual({ source: "unknown" });
  });

  it("ignores unknown events and survives garbage", () => {
    expect(normalize("FutureEvent", {}, ctx())).toEqual([]);
    const [draft] = normalize("PreToolUse", null, ctx());
    expect(draft?.payload).toEqual({ toolName: "unknown" });
  });
});
