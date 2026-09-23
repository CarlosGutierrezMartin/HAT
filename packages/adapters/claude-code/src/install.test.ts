import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { applyChanges, backupPathFor } from "@hat/core/files";
import type { InstallContext, InstallPlan } from "@hat/core/install";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { planPluginInstall, planSettingsInstall, planUninstall, settingsPath } from "./install.ts";
import { HOOK_EVENTS } from "./normalize.ts";

describe("Claude Code installer", () => {
  let dir: string;
  let ctx: InstallContext;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "hat-cc-install-"));
    ctx = {
      scope: "user",
      projectRoot: join(dir, "project"),
      userHome: join(dir, "home"),
      hatHome: join(dir, "home", ".hat"),
      env: {},
      nodePath: join(dir, "node dir", "node"),
      launcherPath: join(dir, "home", ".hat", "bin", "hook.cjs"),
    };
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const apply = (plan: InstallPlan) => {
    const backups = join(ctx.hatHome, "backups", "1");
    applyChanges(plan.changes, backups);
    for (const file of plan.record.files) {
      if (!file.createdFile) file.backupPath = backupPathFor(backups, file.path);
    }
    return plan.record;
  };

  it("adds one async exec-form handler per event and keeps other hooks", () => {
    const path = settingsPath(ctx);
    mkdirSync(join(ctx.userHome, ".claude"), { recursive: true });
    const original = `{\n    "model": "x",\n    "hooks": {\n        "Stop": [\n            {\n                "hooks": [\n                    {\n                        "type": "command",\n                        "command": "say done"\n                    }\n                ]\n            }\n        ]\n    }\n}\n`;
    writeFileSync(path, original);
    const record = apply(planSettingsInstall(ctx));
    const settings = JSON.parse(readFileSync(path, "utf8"));
    expect(Object.keys(settings.hooks).sort()).toEqual([...HOOK_EVENTS].sort());
    expect(settings.hooks.Stop).toHaveLength(2);
    expect(settings.hooks.Stop[1].hooks[0]).toEqual({
      type: "command",
      command: ctx.nodePath,
      args: [ctx.launcherPath, "claude-code", "Stop"],
      async: true,
    });
    expect(readFileSync(path, "utf8")).toContain('\n    "model"');

    // Installing twice does not duplicate handlers.
    const again = apply(planSettingsInstall(ctx, record));
    expect(JSON.parse(readFileSync(path, "utf8")).hooks.Stop).toHaveLength(2);

    const files = again.files.map((f, i) => {
      const backupPath = record.files[i]?.backupPath;
      return backupPath ? { ...f, backupPath } : f;
    });
    const { changes } = planUninstall({ ...again, files }, ctx);
    applyChanges(changes, join(ctx.hatHome, "backups", "2"));
    expect(readFileSync(path, "utf8")).toBe(original);
  });

  it("creates the file when missing and deletes it on uninstall", () => {
    ctx.scope = "project";
    const path = settingsPath(ctx);
    expect(path).toBe(join(ctx.projectRoot, ".claude", "settings.local.json"));
    const record = apply(planSettingsInstall(ctx));
    expect(record.files[0]?.createdFile).toBe(true);
    applyChanges(planUninstall(record, ctx).changes, join(dir, "b"));
    expect(() => readFileSync(path)).toThrow();
  });

  it("plans a local marketplace plugin and cleans up empty keys afterwards", () => {
    const userSettings = join(ctx.userHome, ".claude", "settings.json");
    mkdirSync(join(ctx.userHome, ".claude"), { recursive: true });
    writeFileSync(userSettings, '{\n  "model": "x"\n}\n');
    const plan = planPluginInstall(ctx, "/usr/bin/claude");
    expect(plan.commands.map((c) => c.argv.slice(1))).toEqual([
      ["plugin", "marketplace", "add", join(ctx.hatHome, "claude-plugin")],
      ["plugin", "install", "hat@hat-local", "--scope", "user"],
    ]);
    const hooksFile = plan.changes.find((c) => c.path.endsWith(join("hooks", "hooks.json")));
    expect(JSON.parse(hooksFile?.after ?? "{}").hooks.PostToolUse[0].hooks[0].async).toBe(true);
    applyChanges(plan.changes, join(dir, "b"));

    // What `claude plugin uninstall` + `marketplace remove` leave behind (verified with 2.1.281).
    writeFileSync(
      userSettings,
      '{\n  "model": "x",\n  "enabledPlugins": {},\n  "extraKnownMarketplaces": {}\n}\n',
    );
    const uninstall = planUninstall(plan.record, ctx, "/usr/bin/claude");
    expect(uninstall.commands.map((c) => c.argv[2])).toEqual(["uninstall", "marketplace"]);
    applyChanges(uninstall.cleanup(), join(dir, "b2"));
    expect(readFileSync(userSettings, "utf8")).toBe('{\n  "model": "x"\n}\n');
  });
});
