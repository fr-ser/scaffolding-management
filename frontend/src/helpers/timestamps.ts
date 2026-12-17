const dateTimeFormat = new Intl.DateTimeFormat("de-DE", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Europe/Berlin",
});
const relativeTimeFormat = new Intl.RelativeTimeFormat("de");

/** A timestamp of the backend (Unix seconds) in German local time, e.g. `16.12.2026, 12:30`. */
export function formatTimestamp(timestamp: number): string {
  return dateTimeFormat.format(new Date(timestamp * 1000));
}

/**
 * How long before or after `now` (in milliseconds) a timestamp (Unix seconds) is,
 * e.g. `vor 30 Minuten` or `in 2 Stunden`.
 */
export function formatRelativeTime(timestamp: number, now: number): string {
  const minutes = Math.round((timestamp * 1000 - now) / 60_000);
  if (minutes === 0) return "gerade eben";
  if (Math.abs(minutes) < 60) return relativeTimeFormat.format(minutes, "minute");
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 24) return relativeTimeFormat.format(hours, "hour");
  return relativeTimeFormat.format(Math.round(hours / 24), "day");
}
