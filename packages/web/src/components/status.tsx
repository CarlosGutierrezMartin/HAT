import type { BoardColumn } from "@hat/core/enums";
import { useTranslation } from "react-i18next";
import { eventTypeKey } from "../i18n.ts";
import { Glyph } from "./Glyph.tsx";

/**
 * Column states: colour, glyph and text together (WCAG 1.4.1). The glyphs read
 * as a terminal checklist: empty, running, attention, question, done, struck.
 */
export const COLUMN_STYLE: Record<BoardColumn, { glyph: string; color: string }> = {
  backlog: { glyph: "[ ]", color: "var(--st-backlog)" },
  working: { glyph: "[>]", color: "var(--st-working)" },
  needs_you: { glyph: "[!]", color: "var(--st-needs)" },
  review: { glyph: "[?]", color: "var(--st-review)" },
  done: { glyph: "[✓]", color: "var(--st-done)" },
  dropped: { glyph: "[-]", color: "var(--st-dropped)" },
};

export function ColumnBadge({ column }: { column: BoardColumn }) {
  const { t } = useTranslation();
  const { glyph, color } = COLUMN_STYLE[column];
  return (
    <span className="inline-flex items-center gap-1.5 text-sm font-bold" style={{ color }}>
      <Glyph char={glyph} />
      {t(`web.columns.${column}`)}
    </span>
  );
}

const EVENT_GLYPHS: Record<string, { glyph: string; color?: string }> = {
  "session.started": { glyph: "┬" },
  "session.ended": { glyph: "┴" },
  "prompt.submitted": { glyph: ">", color: "var(--st-working)" },
  "tool.started": { glyph: "$" },
  "tool.completed": { glyph: "$" },
  "tool.failed": { glyph: "✕", color: "var(--st-dropped)" },
  "permission.requested": { glyph: "!", color: "var(--st-needs)" },
  "turn.stopped": { glyph: "■", color: "var(--st-review)" },
  "turn.failed": { glyph: "✕", color: "var(--st-dropped)" },
  "turn.interrupted": { glyph: "‖", color: "var(--st-needs)" },
  "subagent.started": { glyph: "├" },
  "subagent.stopped": { glyph: "└" },
  "context.compacted": { glyph: "≡" },
  "harness.snapshot": { glyph: "#", color: "var(--brand)" },
  "instructions.loaded": { glyph: "§", color: "var(--brand)" },
  "config.changed": { glyph: "*", color: "var(--brand)" },
  "usage.reported": { glyph: "%" },
};

export function EventIcon({ type }: { type: string }) {
  const { glyph, color } = EVENT_GLYPHS[type] ?? { glyph: "·" };
  return (
    <Glyph
      char={glyph}
      className="inline-block w-[1ch] text-center"
      style={color ? { color } : undefined}
    />
  );
}

export function EventLabel({ type }: { type: string }) {
  const { t } = useTranslation();
  return <>{t(eventTypeKey(type))}</>;
}

export function AgentName({ source }: { source: string }) {
  const { t } = useTranslation();
  return <>{t(`web.agents.${source}`, { defaultValue: source })}</>;
}
