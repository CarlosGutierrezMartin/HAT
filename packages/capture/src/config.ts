import { readFileSync } from "node:fs";
import { join } from "node:path";
import { CAPTURE_LEVELS, type CaptureLevel, DEFAULT_CAPTURE_LEVEL } from "@hat/core/enums";
import { homePath } from "@hat/core/home";

/** Global settings in `~/.hat/config.json`. */
export interface GlobalConfig {
  captureLevel?: CaptureLevel;
  /** Minutes without events before an active run leaves Working. */
  staleAfterMinutes?: number;
  /**
   * Also save every raw hook payload to `~/.hat/fixtures/` so it can be
   * anonymized into a test fixture. Off by default: raw payloads hold secrets.
   */
  captureFixtures?: boolean;
}

/** Optional, versionable per-repository settings in `hat.config.json` (brief §10). */
export interface ProjectConfig {
  name?: string;
  captureLevel?: CaptureLevel;
  harnessFiles?: string[];
}

export interface ServerInfo {
  port: number;
  pid: number;
  startedAt: string;
  version?: string;
}

export const PROJECT_CONFIG_FILE = "hat.config.json";

export function readJson<T>(path: string): T | undefined {
  try {
    return JSON.parse(readFileSync(path, "utf8")) as T;
  } catch {
    return undefined;
  }
}

export function readToken(home: string): string | undefined {
  try {
    return readFileSync(homePath(home, "token"), "utf8").trim() || undefined;
  } catch {
    return undefined;
  }
}

const isLevel = (v: unknown): v is CaptureLevel => CAPTURE_LEVELS.includes(v as CaptureLevel);

/** Capture level precedence: repository, then global, then the default (`metadata`). */
export function resolveCaptureLevel(global?: GlobalConfig, project?: ProjectConfig): CaptureLevel {
  if (isLevel(project?.captureLevel)) return project.captureLevel;
  if (isLevel(global?.captureLevel)) return global.captureLevel;
  return DEFAULT_CAPTURE_LEVEL;
}

export function loadProjectConfig(root: string): ProjectConfig | undefined {
  return readJson<ProjectConfig>(join(root, PROJECT_CONFIG_FILE));
}
