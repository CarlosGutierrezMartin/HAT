import { appendFileSync, mkdirSync, renameSync, statSync } from "node:fs";
import { join } from "node:path";
import { homePath } from "@hat/core/home";

const MAX_LOG_BYTES = 1024 * 1024;

/** Appends a structured JSON line to `~/.hat/logs/<name>.log`, rotating at 1 MiB. Never throws. */
export function logLine(home: string, name: string, entry: Record<string, unknown>): void {
  try {
    const dir = homePath(home, "logs");
    mkdirSync(dir, { recursive: true });
    const file = join(dir, `${name}.log`);
    try {
      if (statSync(file).size > MAX_LOG_BYTES) renameSync(file, `${file}.1`);
    } catch {
      // No log yet.
    }
    appendFileSync(file, `${JSON.stringify({ time: new Date().toISOString(), ...entry })}\n`);
  } catch {
    // Logging must never break the hook.
  }
}
