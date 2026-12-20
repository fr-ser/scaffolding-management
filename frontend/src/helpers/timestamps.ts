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
