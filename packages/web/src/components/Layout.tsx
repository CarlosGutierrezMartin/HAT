import { Link, Outlet, useParams } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { type LiveState, useLiveUpdates } from "../api.ts";
import { Glyph } from "./Glyph.tsx";
import { Logo } from "./Logo.tsx";

function LiveIndicator({ state }: { state: LiveState }) {
  const { t } = useTranslation();
  const color =
    state === "live"
      ? "var(--st-done)"
      : state === "offline"
        ? "var(--st-dropped)"
        : "var(--muted)";
  const label =
    state === "live"
      ? t("web.app.live")
      : state === "offline"
        ? t("web.app.offline")
        : t("web.app.connecting");
  return (
    <span className="inline-flex items-center gap-1.5 text-sm" style={{ color }}>
      <Glyph char={state === "live" ? "●" : state === "offline" ? "✕" : "○"} />
      {label}
    </span>
  );
}

const navLink =
  "px-2 py-0.5 text-muted no-underline hover:text-text data-[status=active]:bg-brand data-[status=active]:font-bold data-[status=active]:text-bg";

export function Layout() {
  const { t } = useTranslation();
  const live = useLiveUpdates();
  const params = useParams({ strict: false }) as { projectId?: string };
  return (
    <div className="min-h-screen">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-surface focus:px-3 focus:py-2"
      >
        {t("web.nav.skip")}
      </a>
      <header className="sticky top-0 z-10 border-b border-line bg-bg">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center gap-x-6 gap-y-2 px-4 py-2">
          <Link to="/" className="flex items-center gap-3 text-text no-underline">
            <Logo />
            <span className="text-xl font-bold tracking-tight">{t("app.name")}</span>
          </Link>
          <nav aria-label={t("web.nav.primary")} className="flex items-center gap-3">
            <Link to="/" className={navLink} activeOptions={{ exact: true }}>
              {t("web.nav.projects")}
            </Link>
            {params.projectId && (
              <Link
                to="/projects/$projectId/board"
                params={{ projectId: params.projectId }}
                className={navLink}
              >
                {t("web.nav.board")}
              </Link>
            )}
            <Link to="/settings" className={navLink}>
              {t("web.nav.settings")}
            </Link>
          </nav>
          <div className="ml-auto">
            <LiveIndicator state={live} />
          </div>
        </div>
      </header>
      <main id="main" tabIndex={-1} className="mx-auto max-w-[1600px] px-4 py-6 outline-none">
        <Outlet />
      </main>
    </div>
  );
}
