// The business operates in Germany, so calendar dates refer to German local time.
const BUSINESS_TIME_ZONE = "Europe/Berlin";

/**
 * Returns the calendar date ("YYYY-MM-DD") of the given instant in the business time zone.
 */
export function getBusinessDate(instant: Date = new Date()): string {
  // The "en-CA" locale formats dates as YYYY-MM-DD
  return new Intl.DateTimeFormat("en-CA", { timeZone: BUSINESS_TIME_ZONE }).format(instant);
}

/** The calendar days from one business date ("YYYY-MM-DD") to another, negative if `to` is earlier. */
export function getDaysBetween(from: string, to: string): number {
  return (Date.parse(to) - Date.parse(from)) / (24 * 60 * 60 * 1000);
}

/** Adds calendar days to a business date ("YYYY-MM-DD"). */
export function addDays(date: string, days: number): string {
  const result = new Date(`${date}T00:00:00Z`);
  result.setUTCDate(result.getUTCDate() + days);
  return result.toISOString().slice(0, 10);
}
