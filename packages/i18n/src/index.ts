import en from "./locales/en.json" with { type: "json" };
import es from "./locales/es.json" with { type: "json" };

export const SUPPORTED_LOCALES = ["en", "es"] as const;
export type Locale = (typeof SUPPORTED_LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "en";

/** Catalog shape is defined by the English catalog; every locale must match it. */
export type Catalog = typeof en;
export const catalogs: Record<Locale, Catalog> = { en, es };

/** Picks a supported locale from POSIX locale variables (`LC_ALL`, `LC_MESSAGES`, `LANG`). */
export function detectLocale(env: NodeJS.ProcessEnv = process.env): Locale {
  const raw = env.LC_ALL || env.LC_MESSAGES || env.LANG || "";
  const lang = raw.toLowerCase().split(/[_.@-]/)[0];
  return SUPPORTED_LOCALES.find((l) => l === lang) ?? DEFAULT_LOCALE;
}

/**
 * Minimal lookup for non-React consumers (CLI, hooks). Keys are dot paths;
 * `{{name}}` placeholders are interpolated. The dashboard uses react-i18next
 * with these same catalogs. Missing keys return the key itself.
 */
export function translate(
  locale: Locale,
  key: string,
  params: Record<string, string> = {},
): string {
  let node: unknown = catalogs[locale];
  for (const part of key.split(".")) {
    node =
      typeof node === "object" && node !== null
        ? (node as Record<string, unknown>)[part]
        : undefined;
  }
  if (typeof node !== "string") {
    return key;
  }
  return node.replace(/\{\{(\w+)\}\}/g, (match, name: string) => params[name] ?? match);
}
