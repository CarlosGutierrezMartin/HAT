import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { verifyChain } from "@hat/core/chain";
import { ulid } from "@hat/core/ulid";
import { DATABASE_FILENAME, EventStore } from "@hat/store";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import pkg from "../package.json" with { type: "json" };
import { COMMANDS, run } from "./cli.ts";
import type { CliContext, CommandResult } from "./context.ts";

let root: string;
let userHome: string;
let hatHome: string;
let project: string;
let distDir: string;
let emptyPath: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "hat-cli-"));
  userHome = join(root, "home dir");
  hatHome = join(userHome, ".hat");
  project = join(root, "project");
  distDir = join(root, "dist");
  emptyPath = join(root, "empty-path");
  for (const d of [userHome, project, distDir, emptyPath]) mkdirSync(d, { recursive: true });
  writeFileSync(join(distDir, "hook.cjs"), "// hook bundle\n");
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

async function hat(
  argv: string[],
  options: { env?: NodeJS.ProcessEnv; overrides?: Partial<CliContext> } = {},
) {
  const out: string[] = [];
  const err: string[] = [];
  const env = { LANG: "en_US.UTF-8", HAT_HOME: hatHome, PATH: emptyPath, ...options.env };
  const code = await run(argv, { out: (l) => out.push(l), err: (l) => err.push(l) }, env, {
    userHome,
    cwd: project,
    distDir,
    isTTY: false,
    ask: async (_q, _c, fallback) => fallback,
    ...options.overrides,
  });
  return { code, out: out.join("\n"), err: err.join("\n") };
}

describe("hat CLI basics", () => {
  it("prints the version and help with every v0.1 command", async () => {
    expect(await hat(["--version"])).toMatchObject({ code: 0, out: pkg.version });
    const { code, out } = await hat([]);
    expect(code).toBe(0);
    for (const command of COMMANDS) expect(out).toContain(command);
  });

  it("localizes help and rejects unknown commands", async () => {
    expect((await hat(["--help"], { env: { LANG: "es_ES.UTF-8" } })).out).toContain("Uso: hat");
    expect(await hat(["nope"])).toMatchObject({ code: 2 });
  });
});

describe("hat init / uninstall (settings mode)", () => {
  const claudeSettings = () => join(userHome, ".claude", "settings.json");
  const codexHooks = () => join(userHome, ".codex", "hooks.json");

  it("detects nothing and says so", async () => {
    expect(await hat(["init"])).toMatchObject({ code: 1 });
  });

  it("shows a dry run without touching anything", async () => {
    mkdirSync(join(userHome, ".claude"), { recursive: true });
    const { code, out } = await hat(["init", "--dry-run", "--agent", "claude-code"]);
    expect(code).toBe(0);
    expect(out).toContain("+ ");
    expect(out).toContain("Dry run");
    expect(existsSync(claudeSettings())).toBe(false);
    expect(existsSync(join(hatHome, "bin", "hook.cjs"))).toBe(false);
  });

  it("installs for both agents and restores their files exactly on uninstall", async () => {
    mkdirSync(join(userHome, ".claude"), { recursive: true });
    mkdirSync(join(userHome, ".codex"), { recursive: true });
    const claudeOriginal =
      '{\n    "theme": "dark",\n    "hooks": {\n        "Stop": [{ "hooks": [{ "type": "command", "command": "notify" }] }]\n    }\n}\n';
    writeFileSync(claudeSettings(), claudeOriginal);

    const init = await hat(["init", "--scope", "user"]);
    expect(init.err).toBe("");
    expect(init.code).toBe(0);
    expect(init.out).toContain("Codex only runs hooks you trust");
    expect(readFileSync(join(hatHome, "bin", "hook.cjs"), "utf8")).toBe("// hook bundle\n");
    const settings = JSON.parse(readFileSync(claudeSettings(), "utf8"));
    expect(settings.theme).toBe("dark");
    expect(settings.hooks.PostToolUse[0].hooks[0].args[1]).toBe("claude-code");
    expect(JSON.parse(readFileSync(codexHooks(), "utf8")).hooks.Interrupt).toHaveLength(1);

    // Idempotent.
    expect((await hat(["init", "--scope", "user"])).code).toBe(0);
    expect(JSON.parse(readFileSync(claudeSettings(), "utf8")).hooks.Stop).toHaveLength(2);

    const status = await hat(["status"]);
    expect(status.out).toContain("Hooks: Claude Code (settings, user scope)");
    expect(status.out).toContain("Hooks: Codex (hooks-json, user scope)");

    const doctor = await hat(["doctor"]);
    expect(doctor.out).toContain("Claude Code: 13 hooks installed.");
    expect(doctor.out).toContain("Codex: 11 hooks installed.");

    const uninstall = await hat(["uninstall"]);
    expect(uninstall.code).toBe(0);
    expect(readFileSync(claudeSettings(), "utf8")).toBe(claudeOriginal);
    expect(existsSync(codexHooks())).toBe(false);
    expect(uninstall.out).toContain("Captured data was kept");
    expect((await hat(["uninstall"])).out).toContain("not installed");
  });

  it("installs in project scope into the machine-local settings file", async () => {
    mkdirSync(join(userHome, ".claude"), { recursive: true });
    expect((await hat(["init", "--agent", "claude-code", "--scope", "project"])).code).toBe(0);
    expect(existsSync(join(project, ".claude", "settings.local.json"))).toBe(true);
    expect(existsSync(join(project, ".claude", "settings.json"))).toBe(false);
    await hat(["uninstall"]);
    expect(existsSync(join(project, ".claude", "settings.local.json"))).toBe(false);
  });

  it("doctor reports hooks pointing to a Node binary that no longer exists", async () => {
    mkdirSync(join(userHome, ".codex"), { recursive: true });
    await hat(["init", "--agent", "codex"], {
      overrides: { nodePath: join(root, "gone", "node") },
    });
    const doctor = await hat(["doctor"]);
    expect(doctor.code).toBe(1);
    expect(doctor.err).toContain("no longer exists");
  });
});

describe("hat init / uninstall (Claude Code plugin mode)", () => {
  it("drives the claude CLI and leaves settings as they were", async () => {
    const bin = join(root, "bin");
    mkdirSync(bin);
    writeFileSync(join(bin, process.platform === "win32" ? "claude.CMD" : "claude"), "", {
      mode: 0o755,
    });
    const settingsPath = join(userHome, ".claude", "settings.json");
    mkdirSync(join(userHome, ".claude"), { recursive: true });
    const original = '{\n  "model": "sonnet"\n}\n';
    writeFileSync(settingsPath, original);
    const calls: string[] = [];
    // Simulates what Claude Code 2.1.281 does to settings.json (spike: ADR 0016 validation).
    const fakeRun = (argv: string[]): CommandResult => {
      calls.push(argv.slice(1).join(" "));
      const s = JSON.parse(readFileSync(settingsPath, "utf8"));
      if (argv[2] === "install") s.enabledPlugins = { "hat@hat-local": true };
      if (argv[3] === "add")
        s.extraKnownMarketplaces = {
          "hat-local": { source: { source: "directory", path: argv[4] } },
        };
      if (argv[2] === "uninstall") s.enabledPlugins = {};
      if (argv[3] === "remove") s.extraKnownMarketplaces = {};
      writeFileSync(settingsPath, `${JSON.stringify(s, null, 2)}\n`);
      return { status: 0, stdout: "", stderr: "" };
    };
    const env = { PATH: bin };
    expect(
      (await hat(["init", "--agent", "claude-code"], { env, overrides: { run: fakeRun } })).code,
    ).toBe(0);
    expect(calls).toEqual([
      `plugin marketplace add ${join(hatHome, "claude-plugin")}`,
      "plugin install hat@hat-local --scope user",
    ]);
    expect(existsSync(join(hatHome, "claude-plugin", "hat", "hooks", "hooks.json"))).toBe(true);
    expect((await hat(["uninstall"], { env, overrides: { run: fakeRun } })).code).toBe(0);
    expect(calls.slice(2)).toEqual([
      "plugin uninstall hat@hat-local --scope user",
      "plugin marketplace remove hat-local",
    ]);
    expect(readFileSync(settingsPath, "utf8")).toBe(original);
  });
});

describe("hat verify / export / rebuild", () => {
  it("explains when there is no data yet", async () => {
    expect((await hat(["verify"])).out).toContain("No HAT data yet");
  });

  it("exports a verifiable JSONL log", async () => {
    mkdirSync(hatHome, { recursive: true });
    const store = EventStore.open(join(hatHome, DATABASE_FILENAME));
    for (let i = 0; i < 3; i++) {
      store.append({
        id: ulid(),
        schemaVersion: 1,
        occurredAt: new Date().toISOString(),
        source: "codex",
        projectId: "p",
        runId: "r",
        type: "tool.started",
        payload: { toolName: "shell" },
      });
    }
    store.close();
    expect(await hat(["verify"])).toMatchObject({
      code: 0,
      out: "Event log verified. Events checked: 3. Chain intact.",
    });
    const exported = await hat(["export"]);
    const lines = exported.out.split("\n").map((l) => JSON.parse(l) as Record<string, unknown>);
    expect(verifyChain(lines)).toMatchObject({ ok: true, count: 3 });
    expect((await hat(["export", "--output", "events.jsonl"])).code).toBe(0);
    expect(readFileSync(join(project, "events.jsonl"), "utf8").trim().split("\n")).toHaveLength(3);
    expect((await hat(["rebuild"], { env: { LANG: "es_ES.UTF-8" } })).out).toBe(
      "Proyecciones reconstruidas. Eventos reproducidos: 3.",
    );
  });
});

describe("hat fixtures (internal)", () => {
  it("anonymizes captured payloads and lists missing hook events", async () => {
    expect((await hat(["fixtures", "anonymize"])).out).toContain("No captured payloads");
    const dir = join(hatHome, "fixtures", "claude-code");
    mkdirSync(dir, { recursive: true });
    writeFileSync(
      join(dir, "linux-Stop-01J0000000000000000000000A.json"),
      JSON.stringify({ cwd: join(userHome, "code"), hook_event_name: "Stop" }),
    );
    const { code, out } = await hat(["fixtures", "anonymize", "--output", "out"]);
    expect(code).toBe(0);
    expect(out).toContain("claude-code: captured Stop. Still missing: SessionStart");
    const written = JSON.parse(
      readFileSync(
        join(project, "out", "claude-code", "linux-Stop-01J0000000000000000000000A.json"),
        "utf8",
      ),
    );
    expect(written.cwd).toBe("/home/dev/project");
  });

  it("warns in doctor while capture is on", async () => {
    mkdirSync(hatHome, { recursive: true });
    writeFileSync(join(hatHome, "config.json"), JSON.stringify({ captureFixtures: true }));
    expect((await hat(["doctor"])).out).toContain("Fixture capture is on");
  });

  it("rejects an unknown fixtures action", async () => {
    expect(await hat(["fixtures"])).toMatchObject({ code: 2 });
  });
});

describe("hat doctor delivery checks", () => {
  it("reports recent hook errors and failed spool files", async () => {
    const logs = join(hatHome, "logs");
    mkdirSync(join(hatHome, "spool", "failed"), { recursive: true });
    mkdirSync(logs, { recursive: true });
    writeFileSync(join(hatHome, "spool", "failed", "x.jsonl"), "{}\n");
    const now = new Date().toISOString();
    writeFileSync(
      join(logs, "hook.log"),
      [
        JSON.stringify({ time: now, level: "error", message: "boom" }),
        JSON.stringify({ time: "2020-01-01T00:00:00.000Z", level: "error", message: "old" }),
        JSON.stringify({ time: now, level: "warn", message: "meh" }),
        "{truncated",
      ].join("\n"),
    );
    const { out } = await hat(["doctor"]);
    expect(out).toContain("1 hook errors in the last 24 hours");
    expect(out).toContain("1 spool files could not be ingested");
  });

  it("reports signs of lost events from the log", async () => {
    mkdirSync(hatHome, { recursive: true });
    const store = EventStore.open(join(hatHome, DATABASE_FILENAME));
    const base = {
      schemaVersion: 1 as const,
      source: "claude-code" as const,
      projectId: "p",
      runId: "r",
    };
    const at = (m: number) => new Date(Date.now() - (10 - m) * 60_000).toISOString();
    store.append({ ...base, id: ulid(), occurredAt: at(0), type: "session.started", payload: {} });
    store.append({
      ...base,
      id: ulid(),
      occurredAt: at(1),
      type: "tool.started",
      payload: { toolName: "Bash", toolUseId: "t1" },
    });
    store.append({ ...base, id: ulid(), occurredAt: at(2), type: "session.ended", payload: {} });
    store.close();
    const { out } = await hat(["doctor"]);
    expect(out).toContain("1 tool calls in finished runs of the last 7 days have no result");
    expect(out).not.toContain("No signs of lost events");
  });
});
