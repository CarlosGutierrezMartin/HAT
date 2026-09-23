import type { CaptureLevel } from "./enums.ts";
import type { HatEventDraft } from "./schema.ts";

/** Payload fields that carry user or agent content, affected by the capture level. */
export const CONTENT_FIELDS = ["prompt", "input", "output", "error", "message"] as const;

/** Maximum length of a content string at the `metadata` level. */
export const METADATA_TEXT_LIMIT = 280;

/**
 * Keys kept from structured tool input/output at the `metadata` level (brief
 * §13: tool names, exit codes and file paths; prompts and outputs truncated).
 */
export const METADATA_KEYS = new Set([
  "file_path",
  "path",
  "notebook_path",
  "pattern",
  "glob",
  "url",
  "command",
  "description",
  "subagent_type",
  "exit_code",
  "exitCode",
  "interrupted",
  "success",
  "stdout",
  "stderr",
  "output",
]);

/**
 * Applies a capture level to a draft:
 * - `minimal`: types and times only; content fields and `raw` are dropped.
 * - `metadata`: content strings are truncated; structured content keeps only
 *   METADATA_KEYS (strings truncated); `raw` is dropped.
 * - `full`: everything is kept (redaction still applies separately).
 */
export function applyCaptureLevel(draft: HatEventDraft, level: CaptureLevel): HatEventDraft {
  if (level === "full") {
    return { ...draft, captureLevel: level };
  }
  const payload: Record<string, unknown> = { ...draft.payload };
  for (const field of CONTENT_FIELDS) {
    if (!(field in payload)) continue;
    const reduced = level === "metadata" ? summarize(payload[field]) : undefined;
    if (reduced === undefined) {
      delete payload[field];
    } else {
      payload[field] = reduced;
    }
  }
  const { raw: _dropped, ...rest } = draft;
  return { ...rest, payload, captureLevel: level } as HatEventDraft;
}

function summarize(value: unknown): unknown {
  if (typeof value === "string") {
    return truncate(value, METADATA_TEXT_LIMIT);
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return value;
  }
  if (Array.isArray(value)) {
    // For example Codex `command: ["npm", "test"]`.
    return value.every((v) => typeof v === "string")
      ? truncate(value.join(" "), METADATA_TEXT_LIMIT)
      : undefined;
  }
  if (value !== null && typeof value === "object") {
    const kept = Object.entries(value).flatMap(([k, v]) => {
      if (!METADATA_KEYS.has(k)) return [];
      const s = summarize(v);
      return s === undefined || (typeof s === "object" && s !== null) ? [] : [[k, s] as const];
    });
    return kept.length > 0 ? Object.fromEntries(kept) : undefined;
  }
  return undefined;
}

/** Truncates to at most `limit` UTF-16 units without splitting a surrogate pair, adding "…". */
export function truncate(text: string, limit: number): string {
  if (text.length <= limit) {
    return text;
  }
  let end = limit - 1;
  const code = text.charCodeAt(end - 1);
  if (code >= 0xd800 && code <= 0xdbff) {
    end--;
  }
  return `${text.slice(0, end)}…`;
}
