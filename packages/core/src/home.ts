import { homedir } from "node:os";
import { join, resolve } from "node:path";

/** Node-only: layout of the HAT data directory (brief §10). */
export const DEFAULT_HOME_DIRNAME = ".hat";

export const HOME_FILES = {
  database: "hat.db",
  config: "config.json",
  token: "token",
  server: "server.json",
  service: "service.json",
  install: "install.json",
  spool: "spool",
  logs: "logs",
  bin: "bin",
  backups: "backups",
  fixtures: "fixtures",
  hookLauncher: join("bin", "hook.cjs"),
  claudePlugin: "claude-plugin",
} as const;

/** `HAT_HOME` if set and non-empty, otherwise `~/.hat`. Always absolute. */
export function resolveHatHome(
  env: NodeJS.ProcessEnv = process.env,
  home: string = homedir(),
): string {
  const override = env.HAT_HOME?.trim();
  return override ? resolve(override) : join(home, DEFAULT_HOME_DIRNAME);
}

export function homePath(home: string, file: keyof typeof HOME_FILES): string {
  return join(home, HOME_FILES[file]);
}
