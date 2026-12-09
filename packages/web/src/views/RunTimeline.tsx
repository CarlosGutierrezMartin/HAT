import type { ApiRunDetail, HatEvent } from "@hat/core";
import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "@tanstack/react-router";
import { ArrowLeft, ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { Button, Disclosure, DisclosurePanel, Heading } from "react-aria-components";
import { useTranslation } from "react-i18next";
import { api } from "../api.ts";
import { ErrorState, Loading } from "../components/States.tsx";
import { AgentName, EventIcon, EventLabel } from "../components/status.tsx";
import { formatDateTime, formatDuration, formatNumber, formatTime, formatUsd } from "../format.ts";

const FAILURE_TYPES = new Set(["tool.failed", "turn.failed"]);

/** One-line summary of an event's payload, from HAT's normalized fields only. */
function summary(event: HatEvent): string | null {
  const p = event.payload as Record<string, unknown>;
  const input = p.input as Record<string, unknown> | undefined;
  const first = (...values: unknown[]) =>
    values.find((v) => typeof v === "string" && v.length > 0) as string | undefined;
  switch (event.type) {
    case "prompt.submitted":
      return first(p.prompt) ?? null;
    case "tool.started":
    case "tool.completed":
    case "tool.failed":
      return [
        p.toolName,
        first(input?.command, input?.file_path, input?.path, input?.pattern, input?.url, p.error),
      ]
        .filter(Boolean)
        .join(" · ");
    case "turn.failed":
      return first(p.errorType, p.error) ?? null;
    case "subagent.started":
    case "subagent.stopped":
      return first(p.agentType, p.agentId) ?? null;
    case "turn.stopped":
      return first(p.message) ?? null;
    case "session.started":
      return first(p.model, p.trigger) ?? null;
    case "instructions.loaded":
      return (
        (p.files as { path: string }[] | undefined)
          ?.map((f) => f.path)
          .join(", ")
          .slice(0, 300) ?? null
      );
    case "config.changed":
      return [p.source, p.path].filter(Boolean).join(" · ") || null;
    default:
      return null;
  }
}

function groupByTurn(events: HatEvent[]): HatEvent[][] {
  const groups: HatEvent[][] = [[]];
  for (const event of events) {
    if (event.type === "prompt.submitted" && (groups.at(-1)?.length ?? 0) > 0) groups.push([]);
    groups.at(-1)?.push(event);
  }
  return groups.filter((g) => g.length > 0);
}

function Stat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="rounded-md border border-line bg-surface px-3 py-2">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mono text-lg">{children}</dd>
    </div>
  );
}

function EventRow({ event, previousAt }: { event: HatEvent; previousAt: string | null }) {
  const { t } = useTranslation();
  const failed = FAILURE_TYPES.has(event.type);
  const text = summary(event);
  const delta = previousAt ? Date.parse(event.occurredAt) - Date.parse(previousAt) : null;
  return (
    <li
      className="grid grid-cols-[auto_1fr] gap-x-3 border-l-4 py-1.5 pl-3"
      style={{ borderColor: failed ? "var(--st-dropped)" : "var(--line)" }}
    >
      <span className="mono pt-0.5 text-xs text-muted">
        <time dateTime={event.occurredAt}>{formatTime(event.occurredAt)}</time>
        {delta !== null && delta > 0 && (
          <span className="block">{t("web.run.after", { time: formatDuration(delta) })}</span>
        )}
      </span>
      <div className="min-w-0">
        <p
          className="flex items-center gap-2"
          style={failed ? { color: "var(--st-dropped)" } : undefined}
        >
          <EventIcon type={event.type} />
          <span className="font-bold">
            <EventLabel type={event.type} />
          </span>
          {text && <span className="mono truncate text-sm text-muted">{text}</span>}
        </p>
        <Disclosure className="mt-0.5">
          <Heading level={4} className="m-0">
            <Button
              slot="trigger"
              className="group inline-flex items-center gap-1 rounded text-xs text-muted outline-none hover:text-text"
            >
              <ChevronRight
                aria-hidden
                size={14}
                className="transition-transform group-aria-expanded:rotate-90"
              />
              {t("web.run.details")}
            </Button>
          </Heading>
          <DisclosurePanel>
            <pre className="mono mt-1 max-h-80 overflow-auto rounded bg-surface-2 p-3 text-xs">
              {JSON.stringify(event.payload, null, 2)}
            </pre>
            <Disclosure className="mt-1">
              <Heading level={5} className="m-0">
                <Button
                  slot="trigger"
                  className="group inline-flex items-center gap-1 rounded text-xs text-muted outline-none hover:text-text"
                >
                  <ChevronRight
                    aria-hidden
                    size={14}
                    className="transition-transform group-aria-expanded:rotate-90"
                  />
                  {t("web.run.raw")}
                </Button>
              </Heading>
              <DisclosurePanel>
                <pre className="mono mt-1 max-h-96 overflow-auto rounded bg-surface-2 p-3 text-xs">
                  {JSON.stringify(event, null, 2)}
                </pre>
              </DisclosurePanel>
            </Disclosure>
          </DisclosurePanel>
        </Disclosure>
      </div>
    </li>
  );
}

export function RunTimeline() {
  const { t } = useTranslation();
  const { runId } = useParams({ from: "/runs/$runId" });
  const detail = useQuery({
    queryKey: ["run", runId],
    queryFn: () => api<ApiRunDetail>(`/api/runs/${encodeURIComponent(runId)}`),
  });
  const events = useQuery({
    queryKey: ["run-events", runId],
    queryFn: () => api<HatEvent[]>(`/api/runs/${encodeURIComponent(runId)}/events?limit=5000`),
  });
  if (detail.isPending || events.isPending) return <Loading />;
  if (detail.isError) return <ErrorState error={detail.error} retry={() => detail.refetch()} />;
  if (events.isError) return <ErrorState error={events.error} retry={() => events.refetch()} />;
  const { run, task, metrics } = detail.data;
  const visible = events.data.filter((e) => e.type !== "usage.reported");
  const turns = groupByTurn(visible);
  const u = run.usage;
  let previousAt: string | null = null;
  let turnNumber = 0;
  return (
    <div className="space-y-6">
      <div>
        <Link
          to="/projects/$projectId/board"
          params={{ projectId: run.projectId }}
          className="inline-flex items-center gap-1 text-sm text-muted"
        >
          <ArrowLeft aria-hidden size={14} />
          {t("web.run.back")}
        </Link>
        <h1 className="mt-1 text-3xl font-bold">{task?.title ?? t("web.board.untitled")}</h1>
        <p className="mono text-sm text-muted">
          {t("web.run.title")} {run.id}
        </p>
      </div>

      <section aria-labelledby="summary-title">
        <h2 id="summary-title" className="signage mb-2 text-lg">
          {t("web.run.summary")}
        </h2>
        <dl className="grid grid-cols-2 gap-[var(--gap)] sm:grid-cols-3 lg:grid-cols-6">
          <Stat label={t("web.run.agent")}>
            <span className="font-sans">
              <AgentName source={run.source} />
            </span>
          </Stat>
          <Stat label={t("web.run.duration")}>{formatDuration(metrics.durationMs)}</Stat>
          <Stat label={t("web.run.turns")}>{metrics.turns}</Stat>
          <Stat label={t("web.run.tools")}>{metrics.toolCalls}</Stat>
          <Stat label={t("web.run.failures")}>
            <span style={metrics.toolFailures > 0 ? { color: "var(--st-dropped)" } : undefined}>
              {metrics.toolFailures}
            </span>
          </Stat>
          <Stat label={t("web.run.waiting")}>{formatDuration(metrics.waitingForHumanMs)}</Stat>
        </dl>
        <dl className="mt-3 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <dt className="inline text-muted">{t("web.run.model")}: </dt>
            <dd className="mono inline">{run.model ?? t("web.run.notAvailable")}</dd>
          </div>
          <div>
            <dt className="inline text-muted">{t("web.run.branch")}: </dt>
            <dd className="mono inline">{run.gitBranch ?? t("web.run.notAvailable")}</dd>
          </div>
          <div>
            <dt className="inline text-muted">{t("web.run.started")}: </dt>
            <dd className="inline">{formatDateTime(run.startedAt)}</dd>
          </div>
          <div>
            <dt className="inline text-muted">{t("web.run.ended")}: </dt>
            <dd className="inline">
              {run.endedAt ? formatDateTime(run.endedAt) : t("web.run.stillRunning")}
            </dd>
          </div>
        </dl>
      </section>

      <section
        aria-labelledby="tokens-title"
        className="rounded-lg border border-line bg-surface p-[var(--card-pad)]"
      >
        <h2 id="tokens-title" className="signage text-lg">
          {t("web.run.tokens")}
        </h2>
        {u.reports === 0 ? (
          <p className="mt-1">
            <span className="font-bold">{t("web.run.notAvailable")}</span>
            <span className="block text-sm text-muted">{t("web.run.notAvailableHint")}</span>
          </p>
        ) : (
          <dl className="mono mt-1 flex flex-wrap gap-x-6 gap-y-1 text-sm">
            <div>
              <dt className="inline font-sans text-muted">{t("web.run.tokensIn")}: </dt>
              <dd className="inline">{formatNumber(u.inputTokens)}</dd>
            </div>
            <div>
              <dt className="inline font-sans text-muted">{t("web.run.tokensOut")}: </dt>
              <dd className="inline">{formatNumber(u.outputTokens)}</dd>
            </div>
            <div>
              <dt className="inline font-sans text-muted">{t("web.run.cacheRead")}: </dt>
              <dd className="inline">{formatNumber(u.cacheReadTokens)}</dd>
            </div>
            {u.agentEstimatedCostMicros > 0 && (
              <div>
                <dt className="inline font-sans text-muted">{t("web.run.cost")}: </dt>
                <dd className="inline">
                  {formatUsd(u.agentEstimatedCostMicros)}{" "}
                  <span className="font-sans text-muted">({t("web.run.estimatedByAgent")})</span>
                </dd>
              </div>
            )}
          </dl>
        )}
      </section>

      <section aria-labelledby="timeline-title">
        <h2 id="timeline-title" className="signage mb-2 text-lg">
          {t("web.run.timeline")}
        </h2>
        <div className="space-y-4">
          {turns.map((group) => {
            const isTurn = group[0]?.type === "prompt.submitted";
            if (isTurn) turnNumber++;
            const heading = isTurn
              ? t("web.run.turn", { n: turnNumber })
              : t("web.run.beforeFirstPrompt");
            return (
              <section
                key={group[0]?.id}
                aria-label={heading}
                className="rounded-lg border border-line bg-surface p-[var(--card-pad)]"
              >
                <h3 className="signage mb-1 text-sm text-muted">{heading}</h3>
                <ol>
                  {group.map((event) => {
                    const row = <EventRow key={event.id} event={event} previousAt={previousAt} />;
                    previousAt = event.occurredAt;
                    return row;
                  })}
                </ol>
              </section>
            );
          })}
        </div>
      </section>
    </div>
  );
}
