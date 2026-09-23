import type { AgentId } from "./enums.ts";
import {
  applyChanges,
  type FileChange,
  formatJsonLike,
  parseJsonObject,
  readText,
} from "./files.ts";

/**
 * Installation contract shared by the agent adapters (brief §11, ADR 0015,
 * ADR 0016). Installation is planned first (so `--dry-run` can show it),
 * applied with backups, and recorded so `hat uninstall` reverts exactly what
 * was added.
 */
export type InstallScope = "user" | "project";
export type InstallMode = "settings" | "plugin" | "hooks-json";

export interface InstallContext {
  scope: InstallScope;
  projectRoot: string;
  userHome: string;
  hatHome: string;
  env: NodeJS.ProcessEnv;
  /** Absolute path of the Node executable used to run hooks. */
  nodePath: string;
  /** Absolute path of HAT's stable hook launcher (`~/.hat/bin/hook.cjs`). */
  launcherPath: string;
}

export interface FileRecord {
  path: string;
  createdFile: boolean;
  /** Dot paths of containers HAT created (for example `hooks.Stop`), removed again when empty. */
  createdKeys: string[];
  /** Backup of the file as it was before HAT first touched it, if it existed. */
  backupPath?: string;
}

export interface InstallRecord {
  agent: AgentId;
  mode: InstallMode;
  scope: InstallScope;
  projectRoot?: string;
  installedAt: string;
  files: FileRecord[];
  /** Plugin mode: keys that existed in the settings files before installing. */
  preexistingKeys?: Record<string, string[]>;
}

export interface CommandStep {
  argv: string[];
  cwd: string;
}

export interface InstallPlan {
  agent: AgentId;
  mode: InstallMode;
  changes: FileChange[];
  commands: CommandStep[];
  /** i18n keys of manual steps to show the user. */
  notes: string[];
  record: InstallRecord;
}

type HookGroup = { matcher?: string; hooks?: unknown[] } & Record<string, unknown>;
type Handler = Record<string, unknown>;

/** True for handlers HAT added: they reference its launcher. */
export function isHatHandler(handler: unknown, launcherPath: string): boolean {
  if (handler === null || typeof handler !== "object") return false;
  const h = handler as { command?: unknown; args?: unknown };
  if (Array.isArray(h.args) && h.args[0] === launcherPath) return true;
  return typeof h.command === "string" && h.command.includes(launcherPath);
}

/**
 * Adds one HAT handler per event, replacing any stale HAT handler, without
 * touching other hooks. Returns the dot paths of containers it created.
 */
export function addHatHandlers(
  root: Record<string, unknown>,
  events: readonly string[],
  makeHandler: (event: string) => Handler,
  launcherPath: string,
): string[] {
  const created: string[] = [];
  if (root.hooks === undefined || root.hooks === null || typeof root.hooks !== "object") {
    root.hooks = {};
    created.push("hooks");
  }
  const hooks = root.hooks as Record<string, HookGroup[]>;
  removeHatHandlers(root, launcherPath, []);
  for (const event of events) {
    if (!Array.isArray(hooks[event])) {
      hooks[event] = [];
      created.push(`hooks.${event}`);
    }
    hooks[event].push({ hooks: [makeHandler(event)] });
  }
  return created;
}

/** Removes every HAT handler; drops groups it empties and the containers HAT created, when empty. */
export function removeHatHandlers(
  root: Record<string, unknown>,
  launcherPath: string,
  createdKeys: readonly string[],
): void {
  const hooks = root.hooks as Record<string, HookGroup[]> | undefined;
  if (!hooks || typeof hooks !== "object") return;
  for (const [event, groups] of Object.entries(hooks)) {
    if (!Array.isArray(groups)) continue;
    hooks[event] = groups.filter((group) => {
      if (!Array.isArray(group?.hooks)) return true;
      const had = group.hooks.length;
      group.hooks = group.hooks.filter((h) => !isHatHandler(h, launcherPath));
      return !(had > 0 && group.hooks.length === 0);
    });
    if (hooks[event].length === 0 && createdKeys.includes(`hooks.${event}`)) delete hooks[event];
  }
  if (Object.keys(hooks).length === 0 && createdKeys.includes("hooks")) delete root.hooks;
}

/** Plans a JSON hook-config install for one file (Claude settings or Codex hooks.json). */
export function planJsonHooksInstall(
  path: string,
  events: readonly string[],
  makeHandler: (event: string) => Handler,
  launcherPath: string,
  previous?: FileRecord,
): { change: FileChange; record: FileRecord } {
  const before = readText(path);
  const root = parseJsonObject(before);
  const created = addHatHandlers(root, events, makeHandler, launcherPath);
  const after = formatJsonLike(root, before);
  return {
    change: { path, before, after },
    record: {
      path,
      createdFile: previous?.createdFile ?? before === null,
      createdKeys: [...new Set([...(previous?.createdKeys ?? []), ...created])],
      ...(previous?.backupPath ? { backupPath: previous.backupPath } : {}),
    },
  };
}

/**
 * Plans the removal of HAT's handlers. When what remains is exactly what the
 * backup contained, the backup's bytes are restored, so the file is left as it
 * was (M5 acceptance criterion).
 */
export function planJsonHooksUninstall(
  record: FileRecord,
  launcherPath: string,
): FileChange | null {
  const before = readText(record.path);
  if (before === null) return null;
  const root = parseJsonObject(before);
  removeHatHandlers(root, launcherPath, record.createdKeys);
  if (record.createdFile && Object.keys(root).length === 0) {
    return { path: record.path, before, after: null };
  }
  const backup = record.backupPath ? readText(record.backupPath) : null;
  if (backup !== null && JSON.stringify(parseJsonObject(backup)) === JSON.stringify(root)) {
    return { path: record.path, before, after: backup };
  }
  const after = formatJsonLike(root, before);
  return after === before ? null : { path: record.path, before, after };
}

export { applyChanges, type FileChange };
