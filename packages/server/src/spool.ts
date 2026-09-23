import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";
import { homePath } from "@hat/core/home";

export interface SpoolResult {
  files: number;
  batches: number;
  failed: number;
}

/**
 * Ingests pending spool files in name (capture time) order (brief §5, step 5).
 * A file is deleted once every batch in it was handed to `ingest`; unreadable
 * files are moved to `spool/failed/` so they never block the queue.
 */
export function drainSpool(home: string, ingest: (batch: unknown) => void): SpoolResult {
  const dir = homePath(home, "spool");
  let names: string[];
  try {
    names = readdirSync(dir)
      .filter((n) => n.endsWith(".jsonl"))
      .sort();
  } catch {
    return { files: 0, batches: 0, failed: 0 };
  }
  const result: SpoolResult = { files: 0, batches: 0, failed: 0 };
  for (const name of names) {
    const path = join(dir, name);
    try {
      const lines = readFileSync(path, "utf8")
        .split("\n")
        .filter((l) => l.trim());
      for (const line of lines) {
        ingest(JSON.parse(line));
        result.batches++;
      }
      rmSync(path, { force: true });
      result.files++;
    } catch {
      mkdirSync(join(dir, "failed"), { recursive: true });
      renameSync(path, join(dir, "failed", name));
      result.failed++;
    }
  }
  return result;
}
