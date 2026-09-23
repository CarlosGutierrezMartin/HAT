import { describe, expect, it } from "vitest";
import { catalogs, detectLocale, SUPPORTED_LOCALES, translate } from "./index.ts";

function leafKeys(node: unknown, prefix = ""): string[] {
  if (typeof node !== "object" || node === null) {
    return [prefix];
  }
  return Object.entries(node).flatMap(([k, v]) => leafKeys(v, prefix ? `${prefix}.${k}` : k));
}

describe("catalogs", () => {
  const reference = leafKeys(catalogs.en).sort();

  it.each(SUPPORTED_LOCALES)("%s has exactly the same keys as en", (locale) => {
    expect(leafKeys(catalogs[locale]).sort()).toEqual(reference);
  });

  it.each(SUPPORTED_LOCALES)("%s has no empty strings", (locale) => {
    for (const key of reference) {
      expect(translate(locale, key), `${locale}:${key}`).not.toBe("");
      expect(translate(locale, key), `${locale}:${key}`).not.toBe(key);
    }
  });
});

describe("translate", () => {
  it("interpolates placeholders", () => {
    expect(translate("en", "cli.unknownCommand", { command: "foo" })).toContain('"foo"');
  });

  it("returns the key when missing", () => {
    expect(translate("es", "does.not.exist")).toBe("does.not.exist");
  });
});

describe("detectLocale", () => {
  it("detects Spanish from LANG", () => {
    expect(detectLocale({ LANG: "es_ES.UTF-8" })).toBe("es");
  });

  it("prefers LC_ALL over LANG", () => {
    expect(detectLocale({ LC_ALL: "en_US.UTF-8", LANG: "es_ES.UTF-8" })).toBe("en");
  });

  it("falls back to English", () => {
    expect(detectLocale({ LANG: "fr_FR.UTF-8" })).toBe("en");
    expect(detectLocale({})).toBe("en");
  });
});
