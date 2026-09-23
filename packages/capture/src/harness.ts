import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

/**
 * Harness fingerprint (brief §18): hash of every configured harness file.
 * Patterns are plain relative paths or `dir/**` for a whole folder.
 */
export interface HarnessLimits {
  maxFiles: number;
  /** Files larger than this are hashed but their content is not sent. */
  maxContentBytes: number;
  /** Files larger than this are listed with size only and hashed by metadata. */
  maxHashBytes: number;
}

export const DEFAULT_HARNESS_LIMITS: HarnessLimits = {
  maxFiles: 500,
  maxContentBytes: 256 * 1024,
  maxHashBytes: 5 * 1024 * 1024,
};

export interface HarnessSnapshot {
  snapshotId: string;
  files: { path: string; sha256: string; size: number }[];
  /** Text contents keyed by hash, to be stored content-addressed. */
  blobs: { sha256: string; size: number; content: string }[];
}

import { sha256Hex } from "@hat/core/sha256";

/**
 * Small inputs use the pure-JS SHA-256: loading `node:crypto` costs 13 ms on
 * Linux and more on Windows, which pushed SessionStart over the 150 ms budget
 * on Windows CI. Large files use `node:crypto`, loaded lazily.
 */
const PURE_JS_LIMIT = 64 * 1024;
const sha256 = (data: string | Uint8Array) =>
  typeof data !== "string" && data.length > PURE_JS_LIMIT
    ? process.getBuiltinModule("node:crypto").createHash("sha256").update(data).digest("hex")
    : sha256Hex(data);
const SKIP_DIRS = new Set([".git", "node_modules"]);

function expand(root: string, pattern: string, limit: number): string[] {
  if (!pattern.endsWith("/**")) {
    const abs = join(root, pattern);
    return existsSync(abs) && statSync(abs).isFile() ? [abs] : [];
  }
  const base = join(root, pattern.slice(0, -3));
  const out: string[] = [];
  const walk = (dir: string) => {
    if (out.length >= limit) return;
    let entries: import("node:fs").Dirent[];
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries.sort((a, b) => (a.name < b.name ? -1 : 1))) {
      if (out.length >= limit) return;
      const abs = join(dir, entry.name);
      if (entry.isDirectory() && !SKIP_DIRS.has(entry.name)) walk(abs);
      else if (entry.isFile()) out.push(abs);
    }
  };
  walk(base);
  return out;
}

function isText(buffer: Buffer): boolean {
  return !buffer.subarray(0, 8000).includes(0);
}

export function snapshotHarness(
  root: string,
  patterns: readonly string[],
  options: { includeContent: boolean; redact?: (text: string) => string; limits?: HarnessLimits },
): HarnessSnapshot {
  const limits = options.limits ?? DEFAULT_HARNESS_LIMITS;
  const seen = new Set<string>();
  const files: HarnessSnapshot["files"] = [];
  const blobs = new Map<string, HarnessSnapshot["blobs"][number]>();
  for (const pattern of patterns) {
    for (const abs of expand(root, pattern, limits.maxFiles)) {
      if (files.length >= limits.maxFiles) break;
      const path = relative(root, abs).split(sep).join("/");
      if (seen.has(path)) continue;
      seen.add(path);
      const size = statSync(abs).size;
      if (size > limits.maxHashBytes) {
        files.push({ path, sha256: sha256(`oversize:${path}:${size}`), size });
        continue;
      }
      const buffer = readFileSync(abs);
      const hash = sha256(buffer);
      files.push({ path, sha256: hash, size });
      if (
        options.includeContent &&
        size <= limits.maxContentBytes &&
        isText(buffer) &&
        !blobs.has(hash)
      ) {
        const text = buffer.toString("utf8");
        blobs.set(hash, {
          sha256: hash,
          size,
          content: options.redact ? options.redact(text) : text,
        });
      }
    }
  }
  files.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  const snapshotId = sha256(files.map((f) => `${f.path}\0${f.sha256}\n`).join(""));
  return { snapshotId, files, blobs: [...blobs.values()] };
}
