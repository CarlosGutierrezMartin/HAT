import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { anonymizeCaptured, anonymizePayload, saveRawFixture } from "./fixtures.ts";
import { runHook } from "./run.ts";

const ULID = "01J0000000000000000000000A";

describe("fixture capture", () => {
  let home: string;
  let project: string;
  beforeEach(() => {
    home = mkdtempSync(join(tmpdir(), "hat-home-"));
    project = mkdtempSync(join(tmpdir(), "hat-proj-"));
  });
  afterEach(() => {
    rmSync(home, { recursive: true, force: true });
    rmSync(project, { recursive: true, force: true });
  });

  const payload = () =>
    JSON.stringify({
      session_id: "3f2b8a4e-1c2d-4e5f-8a9b-0c1d2e3f4a5b",
      hook_event_name: "PreToolUse",
      cwd: project,
      tool_name: "Bash",
      tool_use_id: "toolu_01ABCdef",
      tool_input: { command: `cat ${join(project, "a.txt")}` },
    });
  const fixtureDir = () => join(home, "fixtures", "claude-code");

  it("saves nothing when the flag is off", async () => {
    await runHook("claude-code", "PreToolUse", { env: { HAT_HOME: home }, stdin: payload() });
    expect(existsSync(fixtureDir())).toBe(false);
  });

  it("saves the raw payload and still delivers the event when the flag is on", async () => {
    writeFileSync(join(home, "config.json"), JSON.stringify({ captureFixtures: true }));
    const outcome = await runHook("claude-code", "PreToolUse", {
      env: { HAT_HOME: home },
      stdin: payload(),
    });
    expect(outcome).toBe("spooled");
    const files = readdirSync(fixtureDir());
    expect(files).toHaveLength(1);
    expect(files[0]).toMatch(new RegExp(`^${process.platform}-PreToolUse-[0-9A-Z]{26}\\.json$`));
    const saved = JSON.parse(readFileSync(join(fixtureDir(), files[0] as string), "utf8"));
    expect(saved).toEqual(JSON.parse(payload()));
  });

  it("anonymizes paths, IDs, e-mails and secrets with stable fakes", () => {
    const userHome = join(tmpdir(), "someone");
    const cwd = join(userHome, "code", "app");
    const out = anonymizePayload(
      {
        session_id: "3f2b8a4e-1c2d-4e5f-8a9b-0c1d2e3f4a5b",
        cwd,
        transcript_path: join(userHome, ".claude", "x.jsonl"),
        tool_use_id: "toolu_01ABCdef",
        tool_input: {
          command: `cd ${cwd} && git commit --author "Jane <jane@corp.example>"`,
          env: "GITHUB_TOKEN=ghp_abcdefghijklmnopqrstuvwxyz0123456789",
        },
        again: "3f2b8a4e-1c2d-4e5f-8a9b-0c1d2e3f4a5b",
      },
      { home: userHome },
    ) as Record<string, unknown>;
    const text = JSON.stringify(out);
    expect(out.cwd).toBe("/home/dev/project");
    expect(out.session_id).toBe(out.again);
    expect(out.session_id).toBe("00000000-0000-4000-8000-000000000001");
    expect(out.tool_use_id).toBe("toolu_fixture000000000002");
    expect(text).not.toContain(userHome);
    expect(text).not.toContain("jane@corp.example");
    expect(text).not.toContain("ghp_abcdefghijklmnopqrstuvwxyz0123456789");
  });

  it("redacts identity attributes in OTLP payloads", () => {
    const out = anonymizePayload({
      attributes: [
        { key: "user.email", value: { stringValue: "jane@corp.example" } },
        { key: "model", value: { stringValue: "some-model" } },
      ],
    });
    expect(JSON.stringify(out)).toContain("<redacted>");
    expect(JSON.stringify(out)).toContain("some-model");
  });

  it("anonymizes every capture into the output folder and lists the events", () => {
    saveRawFixture(home, "codex", "Stop", { cwd: project, turn_id: "t1" }, ULID, "linux");
    const out = join(home, "out");
    const result = anonymizeCaptured(home, out);
    expect(result.captured).toEqual({ codex: ["Stop"] });
    const written = JSON.parse(readFileSync(join(out, "codex", `linux-Stop-${ULID}.json`), "utf8"));
    expect(written.cwd).toBe("/home/dev/project");
  });

  it("returns an empty result when nothing was captured", () => {
    expect(anonymizeCaptured(home, join(home, "out"))).toEqual({ written: [], captured: {} });
  });
});
