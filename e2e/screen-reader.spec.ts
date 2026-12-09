import { expect, type Page, test } from "@playwright/test";
import { PROJECT, withToken } from "./helpers.ts";

/**
 * Screen-reader checks (ADR 0030). These read the accessibility tree, which is
 * what VoiceOver and NVDA announce, so they catch what axe rules cannot: a
 * view without one H1, skipped heading levels, missing landmarks, and
 * controls a screen reader would announce without a name. The manual pass in
 * docs/a11y/screen-reader-script.md covers how it sounds.
 */
const VIEWS = [
  ["projects", "/"],
  ["project home", `/projects/${PROJECT}`],
  ["board", `/projects/${PROJECT}/board`],
  ["run timeline", "/runs/run-login"],
  ["settings", "/settings"],
] as const;

const NAMED_ROLES =
  "button|link|textbox|searchbox|combobox|checkbox|radio|switch|menuitem|tab|slider|spinbutton|img";

async function tree(page: Page, path: string): Promise<string> {
  await page.goto(withToken(path));
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
  await page.waitForTimeout(300);
  return page.locator("body").ariaSnapshot();
}

for (const locale of ["en-US", "es-ES"] as const) {
  test.describe(`screen reader (${locale})`, () => {
    test.use({ locale });
    for (const [name, path] of VIEWS) {
      test(`${name} reads as a structured page`, async ({ page }) => {
        const snapshot = await tree(page, path);
        const lines = snapshot.split("\n").map((l) => l.trim());

        // Landmarks a screen-reader user jumps between.
        for (const role of ["banner", "navigation", "main"]) {
          expect(
            lines.some((l) => l.startsWith(`- ${role}`)),
            role,
          ).toBe(true);
        }

        // One H1, and no skipped levels (an H2 followed by an H4, say).
        const levels = lines
          .map((l) => /^- heading .*\[level=(\d)\]/.exec(l)?.[1])
          .filter((l): l is string => l !== undefined)
          .map(Number);
        expect(levels.filter((l) => l === 1)).toHaveLength(1);
        for (let i = 1; i < levels.length; i++) {
          expect(levels[i] as number, `heading levels ${levels.join(",")}`).toBeLessThanOrEqual(
            (levels[i - 1] as number) + 1,
          );
        }

        // Every control is announced with a name.
        const unnamed = lines.filter((l) => new RegExp(`^- (${NAMED_ROLES})(:|$| \\[)`).test(l));
        expect(unnamed).toEqual([]);
      });
    }

    test("the skip link is the first stop and moves focus to the content", async ({ page }) => {
      await tree(page, `/projects/${PROJECT}`);
      await page.keyboard.press("Tab");
      const skip = page.locator(":focus");
      await expect(skip).toHaveAttribute("href", "#main");
      await page.keyboard.press("Enter");
      await expect(page.locator("#main")).toBeFocused();
    });
  });
}

test("every focus stop on the board is announced with a name", async ({ page }) => {
  await tree(page, `/projects/${PROJECT}/board`);
  const unnamed: string[] = [];
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press("Tab");
    const focused = page.locator(":focus");
    if ((await focused.count()) === 0) continue;
    const snapshot = (await focused.ariaSnapshot()).split("\n")[0] ?? "";
    if (new RegExp(`^- (${NAMED_ROLES})(:|$| \\[)`).test(snapshot.trim())) unnamed.push(snapshot);
  }
  expect(unnamed).toEqual([]);
});
