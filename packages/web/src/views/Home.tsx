import type { ApiProject } from "@hat/core";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { api } from "../api.ts";
import { Glyph } from "../components/Glyph.tsx";
import { Onboarding } from "../components/Onboarding.tsx";
import { ErrorState, Loading } from "../components/States.tsx";
import { formatRelative } from "../format.ts";

export function Home() {
  const { t } = useTranslation();
  const projects = useQuery({
    queryKey: ["projects"],
    queryFn: () => api<ApiProject[]>("/api/projects"),
  });
  if (projects.isPending) return <Loading />;
  if (projects.isError)
    return <ErrorState error={projects.error} retry={() => projects.refetch()} />;
  if (projects.data.length === 0) return <Onboarding />;
  return (
    <section aria-labelledby="projects-title">
      <h1 id="projects-title" className="signage mb-4 text-3xl">
        {t("web.home.title")}
      </h1>
      <ul className="grid gap-[var(--gap)] sm:grid-cols-2 xl:grid-cols-3">
        {projects.data.map((p) => (
          <li key={p.id}>
            <Link
              to="/projects/$projectId"
              params={{ projectId: p.id }}
              className="block border border-line bg-surface p-[var(--card-pad)] text-text no-underline hover:border-[var(--brand)]"
            >
              <span className="flex items-center gap-2 text-lg font-bold">
                <Glyph char="~/" className="text-brand" />
                {p.name ?? p.id}
              </span>
              <span className="mt-1 block text-sm text-muted">
                {t("web.home.lastActivity", { time: formatRelative(p.lastSeenAt) })}
                {" · "}
                {t("web.home.runs", { count: p.runs })}
              </span>
              <span className="mono mt-3 flex gap-4 text-sm">
                <span>
                  {t("web.home.tasks")} {p.tasks.total}
                </span>
                <span style={{ color: "var(--st-done)" }}>
                  {t("web.home.accepted")} {p.tasks.accepted}
                </span>
                <span style={{ color: "var(--st-dropped)" }}>
                  {t("web.home.dropped")} {p.tasks.dropped}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
