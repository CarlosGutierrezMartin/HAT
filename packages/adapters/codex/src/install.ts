import { join } from "node:path";
import type { FileChange } from "@hat/core/files";
import {
  type InstallContext,
  type InstallPlan,
  type InstallRecord,
  planJsonHooksInstall,
  planJsonHooksUninstall,
} from "@hat/core/install";
import { HOOK_EVENTS } from "./normalize.ts";

/** `CODEX_HOME` if set, otherwise `~/.codex` (codex-rs/utils/home-dir). */
export function codexHome(ctx: Pick<InstallContext, "env" | "userHome">): string {
  return ctx.env.CODEX_HOME?.trim() || join(ctx.userHome, ".codex");
}

/** HAT always writes `hooks.json`, never the `[hooks]` table in `config.toml` (spike S1). */
export function hooksJsonPath(
  ctx: Pick<InstallContext, "scope" | "projectRoot" | "env" | "userHome">,
): string {
  return ctx.scope === "user"
    ? join(codexHome(ctx), "hooks.json")
    : join(ctx.projectRoot, ".codex", "hooks.json");
}

const quote = (s: string) => `"${s.replace(/"/g, '\\"')}"`;

export function hookHandler(ctx: Pick<InstallContext, "nodePath" | "launcherPath">, event: string) {
  const command = `${quote(ctx.nodePath)} ${quote(ctx.launcherPath)} codex ${event}`;
  return { type: "command", command, commandWindows: command, async: true };
}

export function planInstall(ctx: InstallContext, previous?: InstallRecord): InstallPlan {
  const path = hooksJsonPath(ctx);
  const { change, record } = planJsonHooksInstall(
    path,
    HOOK_EVENTS,
    (event) => hookHandler(ctx, event),
    ctx.launcherPath,
    previous?.files.find((f) => f.path === path),
  );
  return {
    agent: "codex",
    mode: "hooks-json",
    changes: [change],
    commands: [],
    // Codex runs user and project hooks only after the user trusts them (spike S1).
    notes: ["init.notes.codexTrust"],
    record: {
      agent: "codex",
      mode: "hooks-json",
      scope: ctx.scope,
      ...(ctx.scope === "project" ? { projectRoot: ctx.projectRoot } : {}),
      installedAt: new Date().toISOString(),
      files: [record],
    },
  };
}

export function planUninstall(
  record: InstallRecord,
  ctx: Pick<InstallContext, "launcherPath">,
): FileChange[] {
  return record.files.flatMap((f) => planJsonHooksUninstall(f, ctx.launcherPath) ?? []);
}
