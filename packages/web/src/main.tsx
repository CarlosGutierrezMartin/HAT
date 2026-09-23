import "./styles.css";
import "./i18n.ts";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { AnnouncerProvider } from "./components/Announcer.tsx";
import { applyAppearance } from "./prefs.ts";
import { router } from "./router.tsx";

applyAppearance();

const queryClient = new QueryClient({
  defaultOptions: {
    // Live updates come from SSE; no polling, and no refetch storms on focus.
    queries: { staleTime: 30_000, refetchOnWindowFocus: false, retry: 1 },
  },
});

const root = document.getElementById("root");
if (root) {
  createRoot(root).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <AnnouncerProvider>
          <RouterProvider router={router} />
        </AnnouncerProvider>
      </QueryClientProvider>
    </StrictMode>,
  );
}
