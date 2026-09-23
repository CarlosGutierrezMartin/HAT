import type { CaptureLevel } from "./enums.ts";
import type { HatEventDraft } from "./schema.ts";

/** Payload fields that carry user or agent content, affected by the capture level. */
export const CONTENT_FIELDS = ["prompt", "input", "output", "error", "message"] as const;

/** Maximum length of a content string at the `metadata` level. */
export const METADATA_TEXT_LIMIT = 280;

/**
 * Applies a capture level (brief §13) to a draft:
 * - `minimal`: types and times only; content fields and `raw` are dropped.
 * - `metadata`: content strings are truncated, structured content is dropped,
 *   `raw` is dropped.
 * - `full`: everything is kept (redaction still applies separately).
 */
export function applyCaptureLevel(draft: HatEventDraft, level: CaptureLevel): HatEventDraft {
  if (level === "full") {
    return { ...draft, captureLevel: level };
  }
  const payload: Record<string, unknown> = { ...draft.payload };
  for (const field of CONTENT_FIELDS) {
    if (!(field in payload)) {
      continue;
    }
    const value = payload[field];
    if (level === "metadata" && typeof value === "string") {
      payload[field] = truncate(value, METADATA_TEXT_LIMIT);
    } else {
      delete payload[field];
    }
  }
  const { raw: _dropped, ...rest } = draft;
  return { ...rest, payload, captureLevel: level } as HatEventDraft;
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
