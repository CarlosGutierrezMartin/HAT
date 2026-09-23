import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { type FileChange, formatJsonLike, parseJsonObject, readText } from "@hat/core/files";
import {
  type FileRecord,
  type InstallContext,
  type InstallPlan,
  type InstallRecord,
  planJsonHooksInstall,
  planJsonHooksUninstall,
} from "@hat/core/install";
import { HOOK_EVENTS } from "./normalize.ts";

/** Plugin identity inside HAT's local-directory marketplace (ADR 0016). */
export const PLUGIN_MARKETPLACE = "hat-local";
export const PLUGIN_NAME = "hat";
export const PLUGIN_ID = `${PLUGIN_NAME}@${PLUGIN_MARKETPLACE}`;
const PLUGIN_KEYS = ["enabledPlugins", "extraKnownMarketplaces"] as const;

export function claudeConfigDir(ctx: Pick<InstallContext, "env" | "userHome">): string {
  return ctx.env.CLAUDE_CONFIG_DIR?.trim() || join(ctx.userHome, ".claude");
}

/** Settings file HAT edits: user settings, or the machine-local project settings (never the shared one). */
export function settingsPath(
  ctx: Pick<InstallContext, "scope" | "projectRoot" | "env" | "userHome">,
): string {
  return ctx.scope === "user"
    ? join(claudeConfigDir(ctx), "settings.json")
    : join(ctx.projectRoot, ".claude", "settings.local.json");
}

/** Exec-form async command handler (ADR 0015). */
export function hookHandler(ctx: Pick<InstallContext, "nodePath" | "launcherPath">, event: string) {
  return {
    type: "command",
    command: ctx.nodePath,
    args: [ctx.launcherPath, "claude-code", event],
    async: true,
  };
}

/** Direct `settings.json` editing (fallback when the `claude` executable is not available). */
export function planSettingsInstall(ctx: InstallContext, previous?: InstallRecord): InstallPlan {
  const path = settingsPath(ctx);
  const { change, record } = planJsonHooksInstall(
    path,
    HOOK_EVENTS,
    (event) => hookHandler(ctx, event),
    ctx.launcherPath,
    previous?.files.find((f) => f.path === path),
  );
  return {
    agent: "claude-code",
    mode: "settings",
    changes: [change],
    commands: [],
    notes: ["init.notes.claudeReload"],
    record: baseRecord(ctx, "settings", [record]),
  };
}

/** Files of HAT's local marketplace and plugin, generated under `~/.hat/claude-plugin`. */
export function pluginFiles(ctx: InstallContext): FileChange[] {
  const root = join(ctx.hatHome, "claude-plugin");
  const file = (rel: string[], value: unknown): FileChange => {
    const path = join(root, ...rel);
    return { path, before: readText(path), after: formatJsonLike(value, null) };
  };
  const hooks = Object.fromEntries(HOOK_EVENTS.map((e) => [e, [{ hooks: [hookHandler(ctx, e)] }]]));
  return [
    file([".claude-plugin", "marketplace.json"], {
      name: PLUGIN_MARKETPLACE,
      owner: { name: "HAT" },
      plugins: [
        { name: PLUGIN_NAME, source: `./${PLUGIN_NAME}`, description: "HAT observer hooks" },
      ],
    }),
    file([PLUGIN_NAME, ".claude-plugin", "plugin.json"], {
      name: PLUGIN_NAME,
      description: "Captures Claude Code activity for HAT, the local harness observer",
      author: { name: "HAT" },
    }),
    file([PLUGIN_NAME, "hooks", "hooks.json"], { hooks }),
  ];
}

function pluginScope(ctx: InstallContext): string {
  return ctx.scope === "user" ? "user" : "local";
}

/** Plugin installation through Claude Code's own CLI (ADR 0016). */
export function planPluginInstall(ctx: InstallContext, claudePath: string): InstallPlan {
  const root = join(ctx.hatHome, "claude-plugin");
  const cwd = ctx.scope === "user" ? ctx.userHome : ctx.projectRoot;
  const settings = [join(claudeConfigDir(ctx), "settings.json"), settingsPath(ctx)];
  const preexistingKeys: Record<string, string[]> = {};
  for (const path of new Set(settings)) {
    const text = readText(path);
    preexistingKeys[path] =
      text === null
        ? []
        : Object.keys(parseJsonObject(text)).filter((k) =>
            (PLUGIN_KEYS as readonly string[]).includes(k),
          );
  }
  return {
    agent: "claude-code",
    mode: "plugin",
    changes: pluginFiles(ctx),
    commands: [
      { argv: [claudePath, "plugin", "marketplace", "add", root], cwd },
      { argv: [claudePath, "plugin", "install", PLUGIN_ID, "--scope", pluginScope(ctx)], cwd },
    ],
    notes: ["init.notes.claudeReload"],
    record: { ...baseRecord(ctx, "plugin", []), preexistingKeys },
  };
}

export interface UninstallPlan {
  commands: InstallPlan["commands"];
  /** Changes computed now (settings mode). */
  changes: FileChange[];
  /** Changes to compute after the commands ran (plugin mode cleanup). */
  cleanup: () => FileChange[];
}

export function planUninstall(
  record: InstallRecord,
  ctx: InstallContext,
  claudePath?: string,
): UninstallPlan {
  if (record.mode === "settings") {
    const changes = record.files.flatMap((f) => planJsonHooksUninstall(f, ctx.launcherPath) ?? []);
    return { commands: [], changes, cleanup: () => [] };
  }
  const cwd = record.scope === "user" ? ctx.userHome : (record.projectRoot ?? ctx.projectRoot);
  const scopeArg = record.scope === "user" ? "user" : "local";
  const commands = claudePath
    ? [
        { argv: [claudePath, "plugin", "uninstall", PLUGIN_ID, "--scope", scopeArg], cwd },
        { argv: [claudePath, "plugin", "marketplace", "remove", PLUGIN_MARKETPLACE], cwd },
      ]
    : [];
  const cleanup = (): FileChange[] =>
    Object.entries(record.preexistingKeys ?? {}).flatMap(([path, existing]) => {
      const before = readText(path);
      if (before === null) return [];
      const root = parseJsonObject(before);
      let changed = false;
      for (const key of PLUGIN_KEYS) {
        const value = root[key];
        const empty =
          value !== null && typeof value === "object" && Object.keys(value).length === 0;
        if (empty && !existing.includes(key)) {
          delete root[key];
          changed = true;
        }
      }
      if (!changed) return [];
      return [{ path, before, after: formatJsonLike(root, before) }];
    });
  return { commands, changes: [], cleanup };
}

function baseRecord(
  ctx: InstallContext,
  mode: InstallRecord["mode"],
  files: FileRecord[],
): InstallRecord {
  mkdirSync(ctx.hatHome, { recursive: true });
  return {
    agent: "claude-code",
    mode,
    scope: ctx.scope,
    ...(ctx.scope === "project" ? { projectRoot: ctx.projectRoot } : {}),
    installedAt: new Date().toISOString(),
    files,
  };
}
