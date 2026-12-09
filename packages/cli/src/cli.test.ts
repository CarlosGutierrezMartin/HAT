import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { verifyChain } from "@hat/core/chain";
import { ulid } from "@hat/core/ulid";
import { startServer } from "@hat/server";
import { DATABASE_FILENAME, EventStore } from "@hat/store";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import pkg from "../package.json" with { type: "json" };
import { COMMANDS, run } from "./cli.ts";
import type { CliContext, CommandResult } from "./context.ts";
import { scriptedPrompter } from "./ui/prompter.ts";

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
    expect(doctor.out).toContain("Claude Code: 15 hooks installed.");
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

  it("doctor reports hooks pointing to a Node binary that does not start", async () => {
    mkdirSync(join(userHome, ".codex"), { recursive: true });
    const node = join(root, "broken-node");
    writeFileSync(node, "");
    await hat(["init", "--agent", "codex"], { overrides: { nodePath: node } });
    const run: CliContext["run"] = (argv) =>
      argv[0] === node
        ? { status: 134, stdout: "", stderr: "dyld: Library not loaded" }
        : { status: 0, stdout: "", stderr: "" };
    const doctor = await hat(["doctor"], { overrides: { run } });
    expect(doctor.code).toBe(1);
    expect(doctor.err).toContain("does not start");
  });

  it("doctor reports managed settings that only allow managed hooks", async () => {
    mkdirSync(join(userHome, ".claude"), { recursive: true });
    await hat(["init", "--agent", "claude-code"]);
    const managedSettingsPath = join(root, "managed-settings.json");
    const doctor = () => hat(["doctor"], { overrides: { managedSettingsPath } });
    expect((await doctor()).err).not.toContain("allowManagedHooksOnly");
    writeFileSync(managedSettingsPath, JSON.stringify({ allowManagedHooksOnly: true }));
    const blocked = await doctor();
    expect(blocked.code).toBe(1);
    expect(blocked.err).toContain("allowManagedHooksOnly");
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
    const absolute = join(root, "elsewhere.jsonl");
    expect((await hat(["export", "--output", absolute])).code).toBe(0);
    expect(readFileSync(absolute, "utf8").trim().split("\n")).toHaveLength(3);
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

  it("turns capture on and off without touching other settings", async () => {
    mkdirSync(hatHome, { recursive: true });
    const config = join(hatHome, "config.json");
    writeFileSync(config, JSON.stringify({ captureLevel: "full" }));
    expect((await hat(["fixtures", "enable"])).out).toContain("Fixture capture is on");
    expect(JSON.parse(readFileSync(config, "utf8"))).toEqual({
      captureLevel: "full",
      captureFixtures: true,
    });
    expect((await hat(["doctor"])).out).toContain("Fixture capture is on");
    expect((await hat(["fixtures", "disable"])).code).toBe(0);
    expect(JSON.parse(readFileSync(config, "utf8"))).toEqual({ captureLevel: "full" });
    expect((await hat(["doctor"])).out).not.toContain("Fixture capture is on");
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

describe("hat stop and hat service", () => {
  it("reports that nothing is running", async () => {
    expect(await hat(["stop"])).toMatchObject({ code: 0, out: "HAT is not running." });
  });

  const recorder = () => {
    const calls: string[][] = [];
    const run = (argv: string[]): CommandResult => {
      calls.push(argv);
      return { status: 0, stdout: "", stderr: "" };
    };
    return { calls, run };
  };
  const bin = () => writeFileSync(join(distDir, "bin.js"), "// cli\n");

  it("installs and removes a systemd user unit on Linux", async () => {
    bin();
    const { calls, run } = recorder();
    const overrides = { platform: "linux" as const, run, nodePath: "/opt/node dir/bin/node" };
    const unit = join(userHome, ".config", "systemd", "user", "hat.service");

    const dry = await hat(["service", "install", "--dry-run"], { overrides });
    expect(dry.out).toContain("ExecStart=");
    expect(existsSync(unit)).toBe(false);
    expect(calls).toEqual([]);

    expect((await hat(["service", "install"], { overrides })).code).toBe(0);
    const content = readFileSync(unit, "utf8");
    // systemd unquotes C-style escapes, so backslashes in (Windows test) paths are doubled.
    const esc = (s: string) => s.replace(/\\/g, "\\\\");
    expect(content).toContain(
      `ExecStart="/opt/node dir/bin/node" "${esc(join(distDir, "bin.js"))}" "start" "--foreground" "--no-open"`,
    );
    expect(content).toContain(`Environment="HAT_HOME=${esc(hatHome)}"`);
    expect(calls).toEqual([
      ["systemctl", "--user", "daemon-reload"],
      ["systemctl", "--user", "enable", "--now", "hat.service"],
    ]);
    expect((await hat(["doctor"], { overrides })).out).toContain("The server starts at login");
    expect((await hat(["service", "install"], { overrides })).out).toContain("already installed");

    calls.length = 0;
    expect((await hat(["service", "uninstall"], { overrides })).code).toBe(0);
    expect(existsSync(unit)).toBe(false);
    expect(existsSync(join(hatHome, "service.json"))).toBe(false);
    expect(calls).toEqual([
      ["systemctl", "--user", "disable", "--now", "hat.service"],
      ["systemctl", "--user", "daemon-reload"],
    ]);
  });

  it("writes a launchd agent on macOS and escapes XML", async () => {
    bin();
    const { calls, run } = recorder();
    const overrides = { platform: "darwin" as const, run, nodePath: "/opt/a&b/node" };
    expect((await hat(["service", "install"], { overrides })).code).toBe(0);
    const plist = readFileSync(
      join(userHome, "Library", "LaunchAgents", "hat-tool.server.plist"),
      "utf8",
    );
    expect(plist).toContain("<string>/opt/a&amp;b/node</string>");
    expect(plist).toContain("<key>RunAtLoad</key>");
    expect(calls[0]?.slice(0, 2)).toEqual(["launchctl", "bootstrap"]);
  });

  it("uses the per-user Run key on Windows", async () => {
    bin();
    const { calls, run } = recorder();
    const overrides = { platform: "win32" as const, run, nodePath: "C:\\Program Files\\node.exe" };
    const { out } = await hat(["service", "install"], { overrides });
    expect(out).toContain("hat start --background");
    expect(calls[0]).toContain(
      `"C:\\Program Files\\node.exe" "${join(distDir, "bin.js")}" start --background --no-open`,
    );
    await hat(["service", "uninstall"], { overrides });
    expect(calls[1]?.slice(0, 2)).toEqual(["reg", "delete"]);
  });

  it("rolls back when enabling fails and never overwrites a foreign file", async () => {
    bin();
    const run = (): CommandResult => ({ status: 1, stdout: "", stderr: "no user bus" });
    const overrides = { platform: "linux" as const, run };
    const unit = join(userHome, ".config", "systemd", "user", "hat.service");
    const failed = await hat(["service", "install"], { overrides });
    expect(failed.code).toBe(1);
    expect(failed.err).toContain("no user bus");
    expect(existsSync(unit)).toBe(false);
    expect(existsSync(join(hatHome, "service.json"))).toBe(false);

    mkdirSync(join(userHome, ".config", "systemd", "user"), { recursive: true });
    writeFileSync(unit, "mine");
    expect((await hat(["service", "install"], { overrides })).code).toBe(1);
    expect(readFileSync(unit, "utf8")).toBe("mine");
  });
});

describe("hat setup (guided installer)", () => {
  const settings = () => join(userHome, ".claude", "settings.json");
  const withClaude = () => mkdirSync(join(userHome, ".claude"), { recursive: true });
  const guided = (answers: unknown[]) => {
    const prompter = scriptedPrompter(answers);
    return { prompter, overrides: { prompter: async () => prompter } };
  };

  it("asks, summarizes, installs and checks health", async () => {
    withClaude();
    const { prompter, overrides } = guided([["claude-code"], "user", "install"]);
    const { code } = await hat(["setup", "--no-start"], { overrides });
    const log = prompter.lines.join("\n");
    expect(code).toBe(0);
    expect(log).toContain("multiselect: Which agents should HAT observe?");
    expect(log).toContain("note: What will change");
    expect(log).toContain("task ok: Claude Code configured (settings hooks)");
    expect(log).toContain("outro: You're all set.");
    expect(existsSync(settings())).toBe(true);
    expect(readFileSync(join(hatHome, "install.json"), "utf8")).toContain("claude-code");
  });

  it("changes nothing when cancelled before installing", async () => {
    withClaude();
    for (const answers of [["cancel"], [["claude-code"], "user", "cancel"]]) {
      const { prompter, overrides } = guided(answers);
      expect((await hat(["setup", "--no-start"], { overrides })).code).toBe(1);
      expect(prompter.lines.at(-1)).toBe("cancel: Setup cancelled. Nothing was changed.");
      expect(existsSync(settings())).toBe(false);
      expect(existsSync(join(hatHome, "install.json"))).toBe(false);
    }
  });

  it("shows the exact diff on request before installing", async () => {
    withClaude();
    const { prompter, overrides } = guided([["claude-code"], "user", "review", "install"]);
    expect((await hat(["setup", "--no-start"], { overrides })).code).toBe(0);
    const log = prompter.lines.join("\n");
    expect(log).toContain(`--- ${settings()}`);
    expect(log.indexOf(`--- ${settings()}`)).toBeLessThan(
      log.indexOf("task ok: Claude Code configured"),
    );
  });

  it("explains when no agent is installed", async () => {
    const { prompter, overrides } = guided([]);
    expect((await hat(["setup", "--no-start"], { overrides })).code).toBe(1);
    expect(prompter.lines.at(-1)).toContain("No supported agent found");
  });

  it("runs unattended with plain output outside a terminal", async () => {
    withClaude();
    const { code, out } = await hat(["setup", "--yes", "--no-start"]);
    expect(code).toBe(0);
    expect(out).toContain("HAT · Harness Engineering & Agentic Organization Tool");
    expect(out).toContain("Claude Code configured (settings hooks)");
    expect(out).not.toContain("\u001b[");
    expect(existsSync(settings())).toBe(true);
  });

  it("sends a bare `hat init` in a terminal to the guided installer", async () => {
    withClaude();
    const { prompter, overrides } = guided([["claude-code"], "user", "cancel"]);
    await hat(["init"], { overrides: { ...overrides, isTTY: true } });
    expect(prompter.lines[0]).toBe("intro: Setup");
  });
});

describe("hat doctor --report", () => {
  it("writes a shareable report with checks and redacted logs", async () => {
    const logs = join(hatHome, "logs");
    mkdirSync(logs, { recursive: true });
    writeFileSync(
      join(logs, "hook.log"),
      `${JSON.stringify({ level: "error", message: `failed in ${userHome}/x with ghp_abcdefghijklmnopqrstuvwxyz0123456789` })}\n`,
    );
    const { code, out } = await hat(["doctor", "--report", "r.md"]);
    expect(code).toBe(0);
    expect(out).toContain("Report written to");
    const report = readFileSync(join(project, "r.md"), "utf8");
    expect(report).toContain("# HAT report");
    expect(report).toContain("## Checks");
    expect(report).toContain("## logs/hook.log");
    expect(report).toContain("failed in ~");
    expect(report).not.toContain(userHome);
    expect(report).not.toContain(JSON.stringify(userHome).slice(1, -1));
    expect(report).not.toContain("ghp_abcdefghijklmnopqrstuvwxyz0123456789");
  });
});

describe("hat import", () => {
  const FIXTURES = join(import.meta.dirname, "../../../fixtures");
  const place = (from: string, to: string) => {
    mkdirSync(dirname(to), { recursive: true });
    copyFileSync(join(FIXTURES, from), to);
  };
  const env = () => ({
    CLAUDE_CONFIG_DIR: join(userHome, "claude"),
    CODEX_HOME: join(userHome, "codex"),
  });
  beforeEach(() => {
    const claude = join(userHome, "claude", "projects", "-home-user-project");
    const session = "00000000-0000-4000-8321-000000000001";
    place("claude-code/transcripts/2.1.321/session.jsonl", join(claude, `${session}.jsonl`));
    for (const ext of ["jsonl", "meta.json"]) {
      place(
        `claude-code/transcripts/2.1.321/session/subagents/agent-fixture01.${ext}`,
        join(claude, session, "subagents", `agent-fixture01.${ext}`),
      );
    }
    const codex = join(userHome, "codex", "sessions", "2026", "01", "01");
    place("codex/rollouts/0.154.0/rollout.jsonl", join(codex, "rollout-a.jsonl"));
    place("codex/rollouts/0.156.1/subagent-rollout.jsonl", join(codex, "rollout-b.jsonl"));
  });

  it("previews with --dry-run and rejects an unknown agent", async () => {
    const preview = await hat(["import", "--dry-run"], { env: env() });
    expect(preview.code).toBe(0);
    expect(preview.out).toContain("Found 3 sessions with 184 events (last 30 days).");
    expect(existsSync(join(hatHome, DATABASE_FILENAME))).toBe(false);
    const claudeOnly = await hat(["import", "--dry-run", "--agent", "claude-code"], { env: env() });
    expect(claudeOnly.out).toContain("Found 1 sessions with 152 events");
    expect((await hat(["import", "--agent", "cursor"], { env: env() })).code).toBe(2);
  });

  it("imports into a running server once, keeping the chain valid", async () => {
    const web = join(root, "web");
    mkdirSync(web, { recursive: true });
    writeFileSync(join(web, "index.html"), "<!doctype html>");
    const server = await startServer({
      home: hatHome,
      version: "0.0.0-test",
      port: 0,
      webRoot: web,
    });
    try {
      const first = await hat(["import"], { env: env() });
      expect(first.code).toBe(0);
      expect(first.out).toContain("Imported 184 new events. Already imported: 0.");
      const again = await hat(["import"], { env: env() });
      expect(again.out).toContain("Imported 0 new events. Already imported: 184.");
      expect(server.store.verify().ok).toBe(true);
      // The Codex subagent lands on its parent's run.
      const parent = server.store.events({ runId: "00000000-0000-4000-8154-000000000001" });
      expect(parent.map((e) => e.type)).toContain("subagent.started");
    } finally {
      await server.close();
    }
  });
});
