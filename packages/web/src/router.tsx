import { createRootRoute, createRoute, createRouter } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { Layout } from "./components/Layout.tsx";
import { Board } from "./views/Board.tsx";
import { Home } from "./views/Home.tsx";
import { ProjectHome } from "./views/ProjectHome.tsx";
import { RunTimeline } from "./views/RunTimeline.tsx";
import { Settings } from "./views/Settings.tsx";

function NotFound() {
  const { t } = useTranslation();
  return <p>{t("web.app.notFound")}</p>;
}

/** Type-safe routes (ADR 0020): every view has a shareable URL. */
const root = createRootRoute({ component: Layout, notFoundComponent: NotFound });
const routes = [
  createRoute({ getParentRoute: () => root, path: "/", component: Home }),
  createRoute({ getParentRoute: () => root, path: "/projects/$projectId", component: ProjectHome }),
  createRoute({ getParentRoute: () => root, path: "/projects/$projectId/board", component: Board }),
  createRoute({ getParentRoute: () => root, path: "/runs/$runId", component: RunTimeline }),
  createRoute({ getParentRoute: () => root, path: "/settings", component: Settings }),
];

export const router = createRouter({
  routeTree: root.addChildren(routes),
  defaultPreload: "intent",
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
