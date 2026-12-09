import type { ApiBoard, ApiCard, ApiProject } from "@hat/core";
import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../api.ts";
import { RecurringFailures } from "../components/RecurringFailures.tsx";
import { ErrorState, Loading } from "../components/States.tsx";
import { AgentName, ColumnBadge } from "../components/status.tsx";
import { formatRelative } from "../format.ts";

function Panel({ title, empty, cards }: { title: ReactNode; empty: string; cards: ApiCard[] }) {
  const { t } = useTranslation();
  return (
    <section className="rounded-lg border border-line bg-surface p-[var(--card-pad)]">
      <h2 className="signage text-lg">{title}</h2>
      {cards.length === 0 ? (
        <p className="mt-2 text-muted">{empty}</p>
      ) : (
        <ul className="mt-2 divide-y divide-[var(--line)]">
          {cards.map((card) => (
            <li
              key={card.taskId}
              className="flex flex-wrap items-center justify-between gap-2 py-2"
            >
              {card.latestRun ? (
                <Link
                  to="/runs/$runId"
                  params={{ runId: card.latestRun.id }}
                  className="font-bold text-text"
                >
                  {card.title ?? t("web.board.untitled")}
                </Link>
              ) : (
                <span className="font-bold">{card.title ?? t("web.board.untitled")}</span>
              )}
              <span className="flex items-center gap-3 text-sm text-muted">
                {card.latestRun && <AgentName source={card.latestRun.source} />}
                {card.latestRun && <span>{formatRelative(card.latestRun.lastEventAt)}</span>}
                <ColumnBadge column={card.column} />
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function ProjectHome() {
  const { t } = useTranslation();
  const { projectId } = useParams({ from: "/projects/$projectId" });
  const board = useQuery({
    queryKey: ["board", projectId],
    queryFn: () => api<ApiBoard>(`/api/projects/${projectId}/board`),
  });
  const projects = useQuery({
    queryKey: ["projects"],
    queryFn: () => api<ApiProject[]>("/api/projects"),
  });
  if (board.isPending) return <Loading />;
  if (board.isError) return <ErrorState error={board.error} retry={() => board.refetch()} />;
  const project = projects.data?.find((p) => p.id === projectId);
  const recent = [...board.data.columns.review, ...board.data.columns.done]
    .sort((a, b) => (b.latestRun?.lastEventAt ?? "").localeCompare(a.latestRun?.lastEventAt ?? ""))
    .slice(0, 5);
  const { accepted = 0, dropped = 0 } = project?.tasks ?? {};
  return (
    <div className="space-y-[var(--gap)]">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-muted">{project?.name ?? projectId}</p>
          <h1 className="signage text-4xl">{t("web.project.question")}</h1>
        </div>
        <Link
          to="/projects/$projectId/board"
          params={{ projectId }}
          className="inline-flex items-center gap-2 rounded border border-line bg-surface px-3 py-2 font-bold text-text no-underline hover:border-[var(--brand)]"
        >
          {t("web.project.openBoard")}
          <ArrowRight aria-hidden size={16} />
        </Link>
      </div>
      <div className="grid gap-[var(--gap)] lg:grid-cols-3">
        <Panel
          title={t("web.project.needsYou")}
          empty={t("web.project.nothingNeeded")}
          cards={board.data.columns.needs_you}
        />
        <Panel
          title={t("web.project.active")}
          empty={t("web.project.nothingActive")}
          cards={board.data.columns.working}
        />
        <Panel
          title={t("web.project.recent")}
          empty={t("web.project.nothingRecent")}
          cards={recent}
        />
      </div>
      <RecurringFailures projectId={projectId} />
      <p className="mono text-sm text-muted">
        {t("web.project.acceptance")}: <span style={{ color: "var(--st-done)" }}>{accepted}</span>
        {" / "}
        <span style={{ color: "var(--st-dropped)" }}>{dropped}</span>
      </p>
    </div>
  );
}
