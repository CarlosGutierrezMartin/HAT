import { defineConfig, devices } from "@playwright/test";

/**
 * Dashboard end-to-end and accessibility tests (M4). They run against the
 * built CLI (`pnpm build` first), started by global-setup with demo data.
 * Set HAT_E2E_CHROMIUM to use a preinstalled Chromium binary.
 */
const executablePath = process.env.HAT_E2E_CHROMIUM;

export default defineConfig({
  testDir: "e2e",
  globalSetup: "./e2e/global-setup.ts",
  fullyParallel: false,
  workers: 1,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    ...devices["Desktop Chrome"],
    viewport: { width: 1440, height: 900 },
    ...(executablePath ? { launchOptions: { executablePath } } : {}),
  },
});
