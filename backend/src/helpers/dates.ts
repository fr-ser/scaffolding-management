// The business operates in Germany, so calendar dates refer to German local time.
const BUSINESS_TIME_ZONE = "Europe/Berlin";

/**
 * Returns the calendar date ("YYYY-MM-DD") of the given instant in the business time zone.
 */
export function getBusinessDate(instant: Date = new Date()): string {
  // The "en-CA" locale formats dates as YYYY-MM-DD
  return new Intl.DateTimeFormat("en-CA", { timeZone: BUSINESS_TIME_ZONE }).format(instant);
}
