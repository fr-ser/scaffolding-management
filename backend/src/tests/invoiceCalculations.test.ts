import { describe, expect, test } from "vitest";

import {
  getInvoiceLineNet,
  getInvoiceNetSum,
  getInvoiceTotals,
  getReminderTotals,
} from "@/global/invoiceCalculations";
import { ArticleKind } from "@/global/types/appTypes";

describe("invoice calculations", () => {
  test("rounds fractional lines before summing", () => {
    expect(getInvoiceLineNet(1.005, 1)).toBe(1.01);
    expect(
      getInvoiceNetSum([
        { price: 1.005, amount: 1 },
        { price: 1.005, amount: 1 },
      ]),
    ).toBe(2.02);
    expect(getInvoiceNetSum([{ price: null, amount: 1 }])).toBe(0);
    expect(getInvoiceNetSum([{ kind: ArticleKind.heading, price: 100, amount: 1 }])).toBe(0);
  });

  test("adds rounded VAT to net", () => {
    expect(getInvoiceTotals(0.03, 0.19)).toEqual({ net: 0.03, vat: 0.01, gross: 0.04 });
    expect(getInvoiceTotals(10, 0.16)).toEqual({ net: 10, vat: 1.6, gross: 11.6 });
  });

  test("sums rounded invoice amounts and individually rounded reminder fees", () => {
    expect(
      getReminderTotals([getInvoiceTotals(0.05, 0.19), getInvoiceTotals(0.05, 0)], 0.045, 0.045),
    ).toEqual({ net: 0.1, vat: 0.01, amountDue: 0.21 });
    expect(getReminderTotals([], 0, null)).toEqual({ net: 0, vat: 0, amountDue: 0 });
  });
});
