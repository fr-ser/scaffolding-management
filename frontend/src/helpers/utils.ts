import { format } from "date-fns";

export function debounce<T extends unknown[]>(
  func: (...args: T) => void,
  wait: number,
): (...args: T) => void {
  let timeoutID: number;

  if (!Number.isInteger(wait)) {
    console.warn("Called debounce without a valid number");
    wait = 300;
  }

  return (...args: T) => {
    clearTimeout(timeoutID);
    timeoutID = window.setTimeout(() => {
      func(...args);
    }, wait);
  };
}

/**
 * This function formats a Date input into an ISO date string (e.g. Date(123456) -> "2021-12-31")
 */
export function formatDateToIsoString(dateToIsoString: Date) {
  return format(dateToIsoString, "yyyy-MM-dd");
}

/**
 * Trims string properties and replaces empty strings with null.
 * The primary use of this is to clean up data before sending it to the backend.
 */
export function trimStringsAndReplaceEmptyWithNull<T extends object>(data: T): T {
  const result: Record<string, unknown> = {};
  const untypedData = data as Record<string, unknown>;
  Object.keys(data).forEach((key) => {
    const value = untypedData[key];
    result[key] = typeof value === "string" ? value.trim() || null : value;
  });
  return result as T;
}

/** Returns the first string that is not blank. */
export function findText(...values: unknown[]): string | undefined {
  return values.find(
    (value): value is string => typeof value === "string" && value.trim().length > 0,
  );
}

/**
 * This function finds the nearest scrollable parent of an element.
 */
export function getScrollableParent(el: HTMLElement | null): HTMLElement | null {
  while (el) {
    const style = window.getComputedStyle(el);
    const overflowY = style.overflowY;
    const isScrollable = overflowY === "auto" || overflowY === "scroll";

    if (isScrollable && el.scrollHeight > el.clientHeight) {
      return el;
    }
    el = el.parentElement;
  }
  return null;
}
