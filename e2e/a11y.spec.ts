import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { PROJECT, withToken } from "./helpers.ts";

/** WCAG 2.2 AA automated checks on every view, in both themes (brief §14). */
const VIEWS = [
  ["projects", "/"],
  ["project home", `/projects/${PROJECT}`],
  ["board", `/projects/${PROJECT}/board`],
  ["run timeline", "/runs/run-login"],
  ["settings", "/settings"],
] as const;

for (const scheme of ["light", "dark"] as const) {
  test.describe(`${scheme} theme`, () => {
    test.use({ colorScheme: scheme });
    for (const [name, path] of VIEWS) {
      test(`${name} has no axe violations`, async ({ page }) => {
        await page.goto(withToken(path));
        // The live SSE stream keeps the network busy, so wait for content instead of "networkidle".
        await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
        await page.waitForTimeout(300);
        const results = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
          .analyze();
        expect(
          results.violations.map(
            (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
          ),
        ).toEqual([]);
      });
    }
  });
}
