import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { delimiter, dirname, isAbsolute, join, relative } from "node:path";

/**
 * Node-only helpers for editing agent configuration files safely (brief §11):
 * every change is planned first, can be shown as a diff, is backed up before it
 * is written, and keeps the file's indentation and trailing newline.
 */
export interface FileChange {
  path: string;
  /** Content before the change; `null` when the file does not exist. */
  before: string | null;
  /** Content after the change; `null` deletes the file. */
  after: string | null;
}

export function readText(path: string): string | null {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return null;
  }
}

/** Parses JSON, treating a missing or empty file as `{}`. Throws on invalid JSON. */
export function parseJsonObject(text: string | null): Record<string, unknown> {
  if (text === null || text.trim() === "") return {};
  const value: unknown = JSON.parse(text);
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Expected a JSON object");
  }
  return value as Record<string, unknown>;
}

/** Serializes like the original: same indentation unit and trailing newline (default 2 spaces + newline). */
export function formatJsonLike(value: unknown, original: string | null): string {
  let indent: string | number = 2;
  const match = original ? /^[{[]\r?\n([ \t]+)\S/m.exec(original) : null;
  if (match?.[1]) indent = match[1];
  const eol = original?.includes("\r\n") ? "\r\n" : "\n";
  const trailing = original === null || /\n$/.test(original);
  const body = JSON.stringify(value, null, indent).replace(/\n/g, eol);
  return trailing ? body + eol : body;
}

/** Applies changes, copying every existing file into `backupDir` first (mirroring its absolute path). */
export function applyChanges(changes: readonly FileChange[], backupDir: string): void {
  for (const change of changes) {
    if (change.before !== null && existsSync(change.path)) {
      const target = backupPathFor(backupDir, change.path);
      mkdirSync(dirname(target), { recursive: true });
      copyFileSync(change.path, target);
    }
  }
  for (const change of changes) {
    if (change.after === null) {
      rmSync(change.path, { force: true });
    } else {
      mkdirSync(dirname(change.path), { recursive: true });
      writeFileSync(change.path, change.after);
    }
  }
}

/** Where `applyChanges` stores the backup of `path` inside `backupDir`. */
export function backupPathFor(backupDir: string, path: string): string {
  return join(backupDir, backupName(path));
}

function backupName(path: string): string {
  // "C:\\x\\y" -> "C/x/y", "/x/y" -> "x/y": a relative path usable under the backup dir.
  const noDrive = path.replace(/^([A-Za-z]):/, "$1");
  return isAbsolute(noDrive) ? relative("/", noDrive) : noDrive;
}

/** Minimal unified-style line diff for `--dry-run` output. */
export function lineDiff(before: string | null, after: string | null): string {
  const a = before === null ? [] : before.replace(/\r\n/g, "\n").replace(/\n$/, "").split("\n");
  const b = after === null ? [] : after.replace(/\r\n/g, "\n").replace(/\n$/, "").split("\n");
  // LCS table; config files are small, so O(n*m) is fine.
  const lcs: number[][] = Array.from({ length: a.length + 1 }, () =>
    new Array<number>(b.length + 1).fill(0),
  );
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      lcs[i]![j] =
        a[i] === b[j] ? lcs[i + 1]![j + 1]! + 1 : Math.max(lcs[i + 1]![j]!, lcs[i]![j + 1]!);
    }
  }
  const out: string[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      out.push(`  ${a[i]}`);
      i++;
      j++;
    } else if (i < a.length && (j >= b.length || lcs[i + 1]![j]! >= lcs[i]![j + 1]!)) {
      out.push(`- ${a[i]}`);
      i++;
    } else {
      out.push(`+ ${b[j]}`);
      j++;
    }
  }
  return out.join("\n");
}

/** Finds an executable on PATH (with PATHEXT on Windows). */
export function which(command: string, env: NodeJS.ProcessEnv = process.env): string | undefined {
  const exts = process.platform === "win32" ? (env.PATHEXT ?? ".EXE;.CMD;.BAT").split(";") : [""];
  for (const dir of (env.PATH ?? env.Path ?? "").split(delimiter)) {
    if (!dir) continue;
    for (const ext of exts) {
      const candidate = join(dir, command + ext.toLowerCase());
      const upper = join(dir, command + ext);
      for (const path of [candidate, upper]) {
        try {
          if (statSync(path).isFile()) return path;
        } catch {
          // Not here.
        }
      }
    }
  }
  return undefined;
}
