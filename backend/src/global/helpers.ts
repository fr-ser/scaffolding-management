/**
 * This function is for compile time checking of completeness of if statements
 * It needs to be passed the parameter, that has been checked exhaustively
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function neverFunction(_: never): never {
  throw new Error("This function should not have been called.");
}

const countryNames = new Map([
  ["DE", "Deutschland"],
  ["AT", "Österreich"],
]);

export function getCountryName(countryCode: string): string {
  return countryNames.get(countryCode) ?? countryCode;
}

/** The German VAT rate of the given date ("YYYY-MM-DD"), by default the current one. */
export function getVatRate(isoDate?: string): number {
  if (!isoDate) return 0.19;
  // the rate was lowered for the second half of 2020
  return isoDate >= "2020-07-01" && isoDate <= "2020-12-31" ? 0.16 : 0.19;
}

/**
 * This function formats a number into a string with a specific number of decimals
 * and optionally adds a currency symbol
 *
 * Defaults:
 * - currency: false
 * - minDecimals: 0 (2 if currency is true): Superseded by currency flag
 * - maxDecimals: 5 (2 if currency is true): Superseded by currency flag
 * - undefinedAs: "-"
 */
export function formatNumber(
  number: number | undefined,
  options?: {
    currency?: boolean;
    minDecimals?: number;
    maxDecimals?: number;
    undefinedAs?: string;
  },
): string {
  let minDecimals = 0;
  let maxDecimals = 5;
  if (options?.minDecimals != null) {
    minDecimals = options.minDecimals;
  }
  if (options?.maxDecimals != null) {
    maxDecimals = options.maxDecimals;
  }
  if (options?.currency) {
    minDecimals = 2;
    maxDecimals = 2;
  }

  if (number == null) {
    return options?.undefinedAs ?? "-";
  }

  let result = number.toLocaleString("de-DE", {
    minimumFractionDigits: minDecimals,
    maximumFractionDigits: maxDecimals,
  });

  if (options?.currency) {
    result = `${result} €`;
  }
  return result;
}

/**
 * This function formats a date input (provided as ISO string) into a date
 * formatted for humans (e.g. 2021-12-31 -> 31.12.2021)
 *
 * Upon request padded dates are used: 2021-01-02 -> 02.01.2021
 */
export function formatIsoDateString(isoDate: string): string {
  const [year, month, day] = isoDate.split("-");
  return `${day}.${month}.${year}`;
}
