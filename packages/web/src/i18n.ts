import { catalogs, SUPPORTED_LOCALES } from "@hat/i18n";
import i18next from "i18next";
import { initReactI18next } from "react-i18next";
import { readPref } from "./prefs.ts";

export type Language = (typeof SUPPORTED_LOCALES)[number];

function detectLanguage(): Language {
  const stored = readPref("language");
  if (stored && (SUPPORTED_LOCALES as readonly string[]).includes(stored))
    return stored as Language;
  const nav = navigator.language.toLowerCase().split("-")[0];
  return (SUPPORTED_LOCALES as readonly string[]).includes(nav ?? "") ? (nav as Language) : "en";
}

void i18next.use(initReactI18next).init({
  resources: Object.fromEntries(SUPPORTED_LOCALES.map((l) => [l, { translation: catalogs[l] }])),
  lng: detectLanguage(),
  fallbackLng: "en",
  interpolation: { escapeValue: false },
  returnNull: false,
});

i18next.on("languageChanged", (lng) => {
  document.documentElement.lang = lng;
});
document.documentElement.lang = i18next.language;

/** Event types are stored as `domain.action`; catalog keys use `domain_action`. */
export const eventTypeKey = (type: string) => `web.eventTypes.${type.replace(".", "_")}`;

export default i18next;
