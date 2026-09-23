import i18next from "i18next";

/** Locale-aware formatting with Intl (brief §14): data stays UTC ISO 8601. */
export function formatDuration(ms: number): string {
  const lng = i18next.language;
  const units: [Intl.NumberFormatOptions["unit"], number][] = [
    ["hour", 3_600_000],
    ["minute", 60_000],
    ["second", 1000],
  ];
  if (ms < 1000)
    return new Intl.NumberFormat(lng, {
      style: "unit",
      unit: "millisecond",
      unitDisplay: "narrow",
    }).format(Math.round(ms));
  const parts: string[] = [];
  let rest = ms;
  for (const [unit, size] of units) {
    const value = Math.floor(rest / size);
    if (value > 0 || (unit === "second" && parts.length === 0)) {
      parts.push(
        new Intl.NumberFormat(lng, { style: "unit", unit, unitDisplay: "narrow" }).format(value),
      );
    }
    rest -= value * size;
    if (parts.length === 2) break;
  }
  return parts.join(" ");
}

export function formatNumber(n: number): string {
  return new Intl.NumberFormat(i18next.language).format(n);
}

export function formatUsd(micros: number): string {
  return new Intl.NumberFormat(i18next.language, {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 4,
  }).format(micros / 1e6);
}

export function formatRelative(iso: string, now = Date.now()): string {
  const diff = Date.parse(iso) - now;
  const rtf = new Intl.RelativeTimeFormat(i18next.language, { numeric: "auto" });
  const abs = Math.abs(diff);
  if (abs < 60_000) return rtf.format(Math.round(diff / 1000), "second");
  if (abs < 3_600_000) return rtf.format(Math.round(diff / 60_000), "minute");
  if (abs < 86_400_000) return rtf.format(Math.round(diff / 3_600_000), "hour");
  return rtf.format(Math.round(diff / 86_400_000), "day");
}

export function formatDateTime(iso: string): string {
  return new Intl.DateTimeFormat(i18next.language, {
    dateStyle: "medium",
    timeStyle: "medium",
  }).format(new Date(iso));
}

export function formatTime(iso: string): string {
  return new Intl.DateTimeFormat(i18next.language, { timeStyle: "medium" }).format(new Date(iso));
}
