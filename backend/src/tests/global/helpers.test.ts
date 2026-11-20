import { expect, test } from "vitest";

import { formatIsoDateString, formatNumber } from "@/global/helpers";

test("formatNumber", () => {
  expect(formatNumber(1234)).toBe("1.234");
  expect(formatNumber(1.234)).toBe("1,234");
  expect(formatNumber(12.34, { maxDecimals: 2 })).toBe("12,34");
  expect(formatNumber(12.349, { maxDecimals: 2 })).toBe("12,35");
  expect(formatNumber(12.34, { currency: true })).toBe("12,34 €");
});

test("formatIsoDateString", () => {
  expect(formatIsoDateString("2050-12-31")).toBe("31.12.2050");
});
