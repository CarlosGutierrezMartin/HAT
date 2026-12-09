import type { BoardColumn } from "@hat/core/enums";
import {
  Activity,
  BookOpen,
  CircleCheck,
  CircleX,
  Eye,
  Flag,
  Gauge,
  GitBranch,
  Hand,
  HardHat,
  Inbox,
  type LucideIcon,
  MessageSquare,
  Minimize2,
  OctagonAlert,
  Pause,
  Power,
  PowerOff,
  Settings2,
  TriangleAlert,
  UserRound,
  Wrench,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { eventTypeKey } from "../i18n.ts";

/** Column states: colour, icon and text together (WCAG 1.4.1). */
export const COLUMN_STYLE: Record<BoardColumn, { icon: LucideIcon; color: string }> = {
  backlog: { icon: Inbox, color: "var(--st-backlog)" },
  working: { icon: Activity, color: "var(--st-working)" },
  needs_you: { icon: Hand, color: "var(--st-needs)" },
  review: { icon: Eye, color: "var(--st-review)" },
  done: { icon: CircleCheck, color: "var(--st-done)" },
  dropped: { icon: CircleX, color: "var(--st-dropped)" },
};

export function ColumnBadge({ column }: { column: BoardColumn }) {
  const { t } = useTranslation();
  const { icon: Icon, color } = COLUMN_STYLE[column];
  return (
    <span className="inline-flex items-center gap-1.5 text-sm font-bold" style={{ color }}>
      <Icon aria-hidden size={16} strokeWidth={2.25} />
      {t(`web.columns.${column}`)}
    </span>
  );
}

const EVENT_ICONS: Record<string, { icon: LucideIcon; color?: string }> = {
  "session.started": { icon: Power },
  "session.ended": { icon: PowerOff },
  "prompt.submitted": { icon: MessageSquare, color: "var(--st-working)" },
  "tool.started": { icon: Wrench },
  "tool.completed": { icon: Wrench },
  "tool.failed": { icon: OctagonAlert, color: "var(--st-dropped)" },
  "permission.requested": { icon: Hand, color: "var(--st-needs)" },
  "turn.stopped": { icon: Flag, color: "var(--st-review)" },
  "turn.failed": { icon: TriangleAlert, color: "var(--st-dropped)" },
  "turn.interrupted": { icon: Pause, color: "var(--st-needs)" },
  "subagent.started": { icon: GitBranch },
  "subagent.stopped": { icon: GitBranch },
  "context.compacted": { icon: Minimize2 },
  "harness.snapshot": { icon: HardHat, color: "var(--brand)" },
  "instructions.loaded": { icon: BookOpen, color: "var(--brand)" },
  "config.changed": { icon: Settings2, color: "var(--brand)" },
  "usage.reported": { icon: Gauge },
};

export function EventIcon({ type }: { type: string }) {
  const { icon: Icon, color } = EVENT_ICONS[type] ?? { icon: UserRound };
  return <Icon aria-hidden size={16} strokeWidth={2.25} style={color ? { color } : undefined} />;
}

export function EventLabel({ type }: { type: string }) {
  const { t } = useTranslation();
  return <>{t(eventTypeKey(type))}</>;
}

export function AgentName({ source }: { source: string }) {
  const { t } = useTranslation();
  return <>{t(`web.agents.${source}`, { defaultValue: source })}</>;
}
