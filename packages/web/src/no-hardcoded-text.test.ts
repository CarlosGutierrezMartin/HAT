import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Brief §14: no visible text in code. Flags JSX text nodes and user-facing
 * attributes (aria-label, title, placeholder, alt) with literal letters.
 * Brand name and punctuation are allowed.
 */
const ALLOWED = new Set(["HAT", "hat init"]);

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : path.endsWith(".tsx") ? [path] : [];
  });
}

describe("dashboard i18n", () => {
  it("has no hardcoded user-facing text in JSX", () => {
    const offenders: string[] = [];
    for (const file of files(import.meta.dirname)) {
      const source = readFileSync(file, "utf8");
      for (const match of source.matchAll(/(?<![=-])>\s*([^<>{}]*[A-Za-zÀ-ÿ]{2,}[^<>{}]*)\s*</g)) {
        const text = (match[1] ?? "").trim();
        // Skip TypeScript generics and comparisons picked up by the regex.
        if (!text || ALLOWED.has(text) || /[=;()]|=>|&&|\|\|/.test(text)) continue;
        offenders.push(`${file}: "${text}"`);
      }
      for (const match of source.matchAll(
        /\b(aria-label|title|placeholder|alt)="([^"]*[A-Za-z][^"]*)"/g,
      )) {
        offenders.push(`${file}: ${match[1]}="${match[2]}"`);
      }
    }
    expect(offenders).toEqual([]);
  });
});
