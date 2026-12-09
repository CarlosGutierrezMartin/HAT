import type { ApiFailures } from "@hat/core";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { api } from "../api.ts";
import { formatRelative } from "../format.ts";
import { Glyph } from "./Glyph.tsx";

const WINDOW_DAYS = 30;

/**
 * Deterministic "what keeps failing" view: tool failures grouped by masked
 * signature, each tied to whether it still happens on the current harness.
 * Status is shown with icon, text and colour together.
 */
export function RecurringFailures({ projectId }: { projectId: string }) {
  const { t } = useTranslation();
  const failures = useQuery({
    queryKey: ["failures", projectId, WINDOW_DAYS],
    queryFn: () => api<ApiFailures>(`/api/projects/${projectId}/failures?days=${WINDOW_DAYS}`),
  });
  const patterns = failures.data?.patterns ?? [];
  return (
    <section aria-labelledby="recurring-failures">
      <h2 id="recurring-failures" className="signage rule-heading text-base">
        {t("web.project.failures")}
      </h2>
      <p className="mt-1 border-l border-line pl-3 text-sm text-muted">
        {t("web.project.failuresHint", { days: WINDOW_DAYS })}
      </p>
      {failures.isSuccess && patterns.length === 0 ? (
        <p className="border-l border-line pl-3 pt-2 text-muted">
          {t("web.project.failuresEmpty", { days: WINDOW_DAYS })}
        </p>
      ) : (
        <ul className="border-l border-line pl-3">
          {patterns.map((p) => (
            <li key={p.signature} className="flex flex-col gap-1 py-2">
              <div className="flex flex-wrap items-baseline gap-2">
                <span className="font-bold" style={{ color: "var(--st-dropped)" }}>
                  <Glyph char="✕ " />
                  {p.toolName}
                </span>
                <code className="mono break-all text-sm">
                  {p.pattern || t("web.project.failureNoMessage")}
                </code>
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted">
                <span>
                  {t("web.project.failureStats", {
                    runs: p.runs,
                    count: p.occurrences,
                    when: formatRelative(p.lastSeenAt),
                  })}
                </span>
                {p.onCurrentHarness === true && (
                  <span
                    className="inline-flex items-center gap-1"
                    style={{ color: "var(--st-needs)" }}
                  >
                    <Glyph char="↻" />
                    {t("web.project.failureCurrent")}
                  </span>
                )}
                {p.onCurrentHarness === false && (
                  <span
                    className="inline-flex items-center gap-1"
                    style={{ color: "var(--st-done)" }}
                  >
                    <Glyph char="✓" />
                    {t("web.project.failureGone")}
                  </span>
                )}
                {p.lastRunId && (
                  <Link to="/runs/$runId" params={{ runId: p.lastRunId }} className="text-text">
                    {t("web.project.failureLastRun")}
                  </Link>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
