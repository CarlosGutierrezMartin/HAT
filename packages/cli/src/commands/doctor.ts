import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { homePath } from "@hat/core/home";
import { isHatHandler } from "@hat/core/install";
import { EventStore } from "@hat/store";
import type { CliContext } from "../context.ts";
import { createTheme, icon, type Level } from "../ui/theme.ts";
import { readManifest } from "./install.ts";
import { health, spoolCount } from "./server.ts";
import { readServiceRecord } from "./service.ts";

export type Check = [Level, string];
const MIN_NODE = [22, 13];
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Claude Code's managed settings file per OS
 * (https://code.claude.com/docs/en/settings#settings-files). With
 * `allowManagedHooksOnly` set there, user, project and plugin hooks never run,
 * so HAT would capture nothing without any visible error.
 */
export function claudeManagedSettingsPath(platform: NodeJS.Platform): string {
  if (platform === "darwin") return "/Library/Application Support/ClaudeCode/managed-settings.json";
  if (platform === "win32") return "C:\\Program Files\\ClaudeCode\\managed-settings.json";
  return "/etc/claude-code/managed-settings.json";
}

function safeCount(count: () => number): number {
  try {
    return count();
  } catch {
    return 0;
  }
}

/** Counts `level: "error"` lines in a structured log (and its rotated copy) newer than `since`. */
export function hookErrorsSince(path: string, since: number): number {
  let count = 0;
  for (const file of [`${path}.1`, path]) {
    let text = "";
    try {
      text = readFileSync(file, "utf8");
    } catch {
      continue;
    }
    for (const line of text.split("\n")) {
      if (!line) continue;
      try {
        const entry = JSON.parse(line) as { level?: unknown; time?: unknown };
        if (
          entry.level === "error" &&
          typeof entry.time === "string" &&
          Date.parse(entry.time) >= since
        )
          count++;
      } catch {
        // Ignore a truncated line.
      }
    }
  }
  return count;
}

/** Runs every `hat doctor` check and returns the translated results. */
export async function runChecks(ctx: CliContext): Promise<Check[]> {
  const results: Check[] = [];
  const add = (level: Level, key: string, params: Record<string, string | number> = {}) =>
    results.push([level, ctx.t(`cli.doctor.${key}`, params)]);

  const [major = 0, minor = 0] = process.versions.node.split(".").map(Number);
  const nodeOk =
    major > (MIN_NODE[0] as number) || (major === MIN_NODE[0] && minor >= (MIN_NODE[1] as number));
  add(nodeOk ? "ok" : "fail", nodeOk ? "nodeOk" : "nodeOld", { version: process.versions.node });

  const tokenPath = homePath(ctx.home, "token");
  if (!existsSync(tokenPath)) add("warn", "tokenMissing");
  else if (ctx.platform !== "win32" && (statSync(tokenPath).mode & 0o077) !== 0)
    add("fail", "tokenPerms", { path: tokenPath });
  else add("ok", "tokenOk");

  const launcher = homePath(ctx.home, "hookLauncher");
  const bundle = join(ctx.distDir, "hook.cjs");
  const records = readManifest(ctx.home).records;
  if (records.length === 0) add("warn", "notInstalled");
  else if (!existsSync(launcher)) add("fail", "launcherMissing", { path: launcher });
  else if (existsSync(bundle) && readFileSync(bundle, "utf8") !== readFileSync(launcher, "utf8"))
    add("warn", "launcherStale");
  else add("ok", "launcherOk");

  for (const record of records) {
    const agent = ctx.t(`web.agents.${record.agent}`);
    const files =
      record.mode === "plugin"
        ? [join(ctx.home, "claude-plugin", "hat", "hooks", "hooks.json")]
        : record.files.map((f) => f.path);
    for (const path of files) {
      let hooks: unknown[] = [];
      try {
        const json = JSON.parse(readFileSync(path, "utf8")) as {
          hooks?: Record<string, { hooks?: unknown[] }[]>;
        };
        hooks = Object.values(json.hooks ?? {}).flatMap((groups) =>
          groups.flatMap((g) => g.hooks ?? []),
        );
      } catch {
        // Reported below as missing.
      }
      const ours = hooks.filter((h) => isHatHandler(h, launcher)) as {
        command?: string;
        args?: string[];
      }[];
      if (ours.length === 0) {
        add("fail", "hooksMissing", { agent, path });
        continue;
      }
      const nodes = new Set(
        ours
          .map((h) => (h.args ? h.command : /^"([^"]+)"/.exec(h.command ?? "")?.[1]))
          .filter(Boolean),
      );
      const missing = [...nodes].filter((n) => !existsSync(n as string));
      // A binary can exist and still not start: a Homebrew upgrade removes the
      // libraries an old Cellar node links against, and every hook then dies
      // before it can write to ~/.hat/logs.
      const broken = [...nodes].filter(
        (n) => existsSync(n as string) && ctx.run([n as string, "--version"], ctx.cwd).status !== 0,
      );
      if (missing.length > 0) add("fail", "nodeMoved", { agent, path: missing.join(", ") });
      else if (broken.length > 0) add("fail", "nodeBroken", { agent, path: broken.join(", ") });
      else add("ok", "hooksOk", { agent, count: ours.length });
    }
    if (record.agent === "codex") add("warn", "codexTrust");
  }

  if (records.some((r) => r.agent === "claude-code")) {
    const managed = ctx.managedSettingsPath ?? claudeManagedSettingsPath(ctx.platform);
    try {
      const settings = JSON.parse(readFileSync(managed, "utf8")) as {
        allowManagedHooksOnly?: unknown;
      };
      if (settings.allowManagedHooksOnly === true)
        add("fail", "managedHooksOnly", { path: managed });
    } catch {
      // No managed settings: nothing blocks user hooks.
    }
  }

  if (readServiceRecord(ctx.home)) add("ok", "serviceInstalled");

  const h = await health(ctx.home);
  add(h ? "ok" : "warn", h ? "serverOk" : "serverDown", h ? { events: h.events } : {});

  try {
    const config = JSON.parse(readFileSync(homePath(ctx.home, "config"), "utf8")) as {
      captureFixtures?: unknown;
    };
    if (config.captureFixtures === true)
      add("warn", "fixturesOn", { path: homePath(ctx.home, "fixtures") });
  } catch {
    // No global config.
  }

  const pending = spoolCount(ctx.home);
  add(pending === 0 ? "ok" : "warn", pending === 0 ? "spoolEmpty" : "spoolPending", {
    count: pending,
  });

  const failedDir = join(homePath(ctx.home, "spool"), "failed");
  const failed = safeCount(() => readdirSync(failedDir).length);
  if (failed > 0) add("warn", "spoolFailed", { count: failed, path: failedDir });

  const hookLog = join(homePath(ctx.home, "logs"), "hook.log");
  const errors = hookErrorsSince(hookLog, Date.now() - DAY_MS);
  add(errors === 0 ? "ok" : "warn", errors === 0 ? "hookErrorsNone" : "hookErrors", {
    count: errors,
    path: hookLog,
  });

  const db = homePath(ctx.home, "database");
  if (existsSync(db)) {
    const store = EventStore.open(db);
    try {
      const v = store.verify();
      add(v.ok ? "ok" : "fail", v.ok ? "chainOk" : "chainBroken", {
        count: v.count,
        seq: v.firstBreak?.seq ?? 0,
      });
      const audit = store.deliveryAudit(new Date(Date.now() - 7 * DAY_MS).toISOString());
      if (audit.unmatchedToolCalls > 0)
        add("warn", "auditUnmatched", { count: audit.unmatchedToolCalls });
      if (audit.runsWithoutStart > 0)
        add("warn", "auditNoStart", { count: audit.runsWithoutStart });
      if (audit.unmatchedToolCalls === 0 && audit.runsWithoutStart === 0) add("ok", "auditOk");
    } finally {
      store.close();
    }
  }

  return results;
}

export function summarizeChecks(ctx: CliContext, checks: Check[]): string {
  const count = (level: Level) => checks.filter(([l]) => l === level).length;
  return ctx.t("cli.doctor.summary", {
    total: checks.length,
    ok: count("ok"),
    warn: count("warn"),
    fail: count("fail"),
  });
}

/** `hat doctor`: actionable checks in the user's language (brief §11). */
export async function doctor(ctx: CliContext): Promise<number> {
  const theme = createTheme(ctx.env, ctx.isTTY, ctx.platform);
  const checks = await runChecks(ctx);
  for (const [level, message] of checks) {
    (level === "fail" ? ctx.io.err : ctx.io.out)(`${icon(theme, level)} ${message}`);
  }
  ctx.io.out("");
  ctx.io.out(theme.bold(summarizeChecks(ctx, checks)));
  return checks.some(([level]) => level === "fail") ? 1 : 0;
}
