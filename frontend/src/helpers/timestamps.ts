import { i18n } from "@/i18n";

// The dates stay in the German format in every language of the web interface, like the business dates.
const dateTimeFormat = new Intl.DateTimeFormat("de-DE", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Europe/Berlin",
});

/** A timestamp of the backend (Unix seconds) in German local time, e.g. `16.12.2026, 12:30`. */
export function formatTimestamp(timestamp: number): string {
  return dateTimeFormat.format(new Date(timestamp * 1000));
}

/** The units of `formatDuration` and their seconds. */
const DURATION_UNITS = [
  ["week", 7 * 24 * 60 * 60],
  ["day", 24 * 60 * 60],
  ["hour", 60 * 60],
  ["minute", 60],
  ["second", 1],
] as const;

/**
 * A duration in the largest unit that needs no fraction, in the language of the web interface,
 * e.g. `1 Stunde` or `90 Minuten`.
 */
export function formatDuration(seconds: number): string {
  const [unit, unitSeconds] =
    DURATION_UNITS.find(([, size]) => seconds >= size && seconds % size === 0) ??
    DURATION_UNITS[DURATION_UNITS.length - 1];
  return new Intl.NumberFormat(i18n.global.locale.value, {
    style: "unit",
    unit,
    unitDisplay: "long",
  }).format(seconds / unitSeconds);
}

/**
 * How long before or after `now` (in milliseconds) a timestamp (Unix seconds) is,
 * in the language of the web interface, e.g. `vor 30 Minuten` or `in 2 Stunden`.
 */
export function formatRelativeTime(timestamp: number, now: number): string {
  const relativeTimeFormat = new Intl.RelativeTimeFormat(i18n.global.locale.value);
  const minutes = Math.round((timestamp * 1000 - now) / 60_000);
  if (minutes === 0) return i18n.global.t("timestamps.justNow");
  if (Math.abs(minutes) < 60) return relativeTimeFormat.format(minutes, "minute");
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 24) return relativeTimeFormat.format(hours, "hour");
  return relativeTimeFormat.format(Math.round(hours / 24), "day");
}
