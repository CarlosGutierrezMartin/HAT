import { expect, test } from "@playwright/test";
import { PROJECT, state, withToken } from "./helpers.ts";

test("removes the token from the address bar", async ({ page }) => {
  await page.goto(withToken(`/projects/${PROJECT}/board`));
  await expect(page.getByRole("heading", { name: "Board" })).toBeVisible();
  expect(page.url()).not.toContain("token=");
});

test("explains how to open the dashboard when there is no token", async ({ page }) => {
  await page.goto(`${state().url}/`);
  await expect(page.getByRole("alert")).toContainText("hat start");
});

test("moves a card to Done with the keyboard only, and announces it", async ({ page }) => {
  await page.goto(withToken(`/projects/${PROJECT}/board`));
  const title = "Update the README with the new env vars";
  const done = page.getByRole("region", { name: /^Done/ });
  await expect(
    page.getByRole("region", { name: /^Working|^Needs you/ }).getByText(title),
  ).toBeVisible();

  // Reach the card's actions button with Tab only (WCAG 2.1.1, 2.5.7).
  const target = new RegExp(`Actions for ${title}`);
  let found = false;
  for (let i = 0; i < 80 && !found; i++) {
    await page.keyboard.press("Tab");
    found = await page.evaluate(
      (source) => new RegExp(source).test(document.activeElement?.getAttribute("aria-label") ?? ""),
      target.source,
    );
  }
  expect(found).toBe(true);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menuitem", { name: "Move to Done" })).toBeVisible();
  await page.keyboard.press("Enter");

  await expect(done.getByText(title)).toBeVisible();
  await expect(
    page.getByRole("status").filter({ hasText: `${title} moved to Done` }),
  ).toBeAttached();
});

test("shows the interface in Spanish", async ({ browser }) => {
  const context = await browser.newContext({ locale: "es-ES" });
  const page = await context.newPage();
  await page.goto(withToken(`/projects/${PROJECT}/board`));
  await expect(page.getByRole("heading", { name: "Tablero" })).toBeVisible();
  await expect(page.getByRole("region", { name: /^Te necesita/ })).toBeVisible();
  await context.close();
});

test("run timeline shows facts and says when tokens are not available", async ({ page }) => {
  await page.goto(withToken("/runs/run-login"));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Fix the flaky login test in auth.spec.ts",
  );
  await expect(page.getByText("Not available")).toBeVisible();
  await expect(page.getByText("Tool failed")).toBeVisible();
  await page.getByRole("button", { name: "Details" }).first().click();
  await expect(page.getByRole("button", { name: "Raw event (JSON)" })).toBeVisible();
});

test("project home groups a failure that repeats across runs", async ({ page }) => {
  await page.goto(withToken(`/projects/${PROJECT}`));
  const panel = page.getByRole("region", { name: "Recurring failures" });
  await expect(panel).toContainText("Exit code <n> | pnpm test auth: failed");
  await expect(panel).toContainText("2 runs");
});
