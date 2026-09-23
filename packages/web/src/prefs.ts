/** Per-browser appearance preferences (not part of the event log). */
export const THEMES = ["light", "dark", "system"] as const;
export type Theme = (typeof THEMES)[number];
export const DENSITIES = ["comfortable", "compact"] as const;
export type Density = (typeof DENSITIES)[number];

type PrefKey = "theme" | "density" | "language";

export function readPref(key: PrefKey): string | null {
  try {
    return localStorage.getItem(`hat.${key}`);
  } catch {
    return null;
  }
}

export function writePref(key: PrefKey, value: string): void {
  try {
    localStorage.setItem(`hat.${key}`, value);
  } catch {
    // Private mode: preferences simply do not persist.
  }
}

export function applyAppearance(theme?: Theme, density?: Density): void {
  const root = document.documentElement;
  root.dataset.theme = theme ?? (readPref("theme") as Theme | null) ?? "system";
  root.dataset.density = density ?? (readPref("density") as Density | null) ?? "comfortable";
}
