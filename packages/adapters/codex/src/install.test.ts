import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { applyChanges, backupPathFor } from "@hat/core/files";
import type { InstallContext } from "@hat/core/install";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { hooksJsonPath, planInstall, planUninstall } from "./install.ts";

describe("Codex installer", () => {
  let dir: string;
  let ctx: InstallContext;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "hat-codex-install-"));
    ctx = {
      scope: "user",
      projectRoot: join(dir, "project"),
      userHome: join(dir, "home"),
      hatHome: join(dir, "home", ".hat"),
      env: { CODEX_HOME: join(dir, "codex home") },
      nodePath: join(dir, "Program Files", "node"),
      launcherPath: join(dir, "home", ".hat", "bin", "hook.cjs"),
    };
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it("writes quoted commands to $CODEX_HOME/hooks.json and restores the file exactly", () => {
    const path = hooksJsonPath(ctx);
    expect(path).toBe(join(dir, "codex home", "hooks.json"));
    mkdirSync(join(dir, "codex home"), { recursive: true });
    const original =
      '{"description":"mine","hooks":{"Stop":[{"hooks":[{"type":"command","command":"notify"}]}]}}';
    writeFileSync(path, original);
    const plan = planInstall(ctx);
    expect(plan.notes).toContain("init.notes.codexTrust");
    applyChanges(plan.changes, join(dir, "b"));
    plan.record.files[0]!.backupPath = backupPathFor(join(dir, "b"), path);
    const hooks = JSON.parse(readFileSync(path, "utf8")).hooks;
    expect(hooks.Interrupt[0].hooks[0]).toEqual({
      type: "command",
      command: `"${ctx.nodePath}" "${ctx.launcherPath}" codex Interrupt`,
      commandWindows: `"${ctx.nodePath}" "${ctx.launcherPath}" codex Interrupt`,
      async: true,
    });
    expect(Object.keys(JSON.parse(readFileSync(path, "utf8")))).toEqual(["description", "hooks"]);
    applyChanges(planUninstall(plan.record, ctx), join(dir, "b2"));
    expect(readFileSync(path, "utf8")).toBe(original);
  });
});
