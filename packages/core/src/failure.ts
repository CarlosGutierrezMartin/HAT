import { sha256Hex } from "./sha256.ts";

/**
 * Deterministic failure signatures (brief v2: "what keeps failing, and did the
 * harness change fix it?"). Two failures share a signature when the same tool
 * fails with the same message once the parts that vary between occurrences
 * (paths, IDs, numbers, quoted values) are masked. No model is involved, so
 * the grouping is free, reproducible and explainable: the masked pattern is
 * shown as-is.
 */

const MAX_PATTERN = 240;
const MAX_LINES = 3;

/**
 * Lines agents add around a tool's own output, which would make every failure
 * of that tool look alike. Observed in Codex results ("Chunk ID: …", "Wall
 * time: …", "Process exited with code …", "Output:", "Script failed").
 */
const BOILERPLATE =
  /^(?:Chunk ID|Wall time|Original token count|Total output lines|Process exited with code|Exit code|Output|Script (?:failed|completed|running))\b.*$/i;

const MASKS: [RegExp, string][] = [
  // ANSI colour codes.
  // biome-ignore lint/suspicious/noControlCharactersInRegex: ESC starts every ANSI colour code.
  [/\u001b\[[0-9;]*m/g, ""],
  // URLs before paths, so their slashes are not read as a path.
  [/\bhttps?:\/\/\S+/g, "<url>"],
  // UUIDs, then long hex (hashes, commit SHAs, object IDs).
  [/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, "<id>"],
  [/\b[0-9a-f]{7,}\b/gi, "<id>"],
  // Short hex tokens that mix digits and letters (chunk and object IDs).
  [/\b(?=[0-9a-f]*\d)(?=[0-9a-f]*[a-f])[0-9a-f]{4,}\b/gi, "<id>"],
  // Quoted values: file names, identifiers, user input.
  [/"[^"\n]{1,200}"|'[^'\n]{1,200}'|`[^`\n]{1,200}`/g, "<str>"],
  // Absolute paths (POSIX, Windows, home) and relative paths with a slash.
  [/(?<![\w.-])(?:[A-Za-z]:)?(?:~|\.{1,2})?[\\/][^\s:,;()[\]{}<>]+/g, "<path>"],
  [/\b[\w.-]+(?:[\\/][\w.-]+)+/g, "<path>"],
  // Numbers: line/column, ports, durations, counts, exit codes.
  [/\d+(?:\.\d+)*/g, "<n>"],
];

/** The masked, comparable form of an error message. */
export function failurePattern(error: string | undefined): string {
  if (!error) return "";
  const all = error
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  const meaningful = all.filter((l) => !BOILERPLATE.test(l));
  // A failure with no output of its own is described by its status line alone.
  const status = all.filter((l) => /code|failed/i.test(l)).slice(-1);
  const lines = (meaningful.length > 0 ? meaningful : status.length > 0 ? status : all).slice(
    0,
    MAX_LINES,
  );
  let text = lines.join(" | ");
  for (const [re, mask] of MASKS) text = text.replace(re, mask);
  return text.replace(/\s+/g, " ").trim().slice(0, MAX_PATTERN);
}

export interface FailureSignature {
  /** Stable 16-hex-digit key: same tool and pattern, same signature. */
  signature: string;
  toolName: string;
  pattern: string;
}

export function failureSignature(toolName: string, error: string | undefined): FailureSignature {
  const pattern = failurePattern(error);
  return {
    signature: sha256Hex(`${toolName}\u0000${pattern}`).slice(0, 16),
    toolName,
    pattern,
  };
}
