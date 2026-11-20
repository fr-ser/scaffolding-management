import Decimal from "decimal.js";

import { ArticleKind } from "@/global/types/appTypes";

export function getInvoiceLineNet(price: number, amount: number): number {
  return new Decimal(price).mul(amount).toDecimalPlaces(2).toNumber();
}

export function getInvoiceNetSum(
  items: { kind?: string; price?: number | null; amount?: number | null }[],
): number {
  const sum = items.reduce((total, item) => {
    if (
      (item.kind != null && item.kind !== ArticleKind.item) ||
      item.price == null ||
      item.amount == null
    )
      return total;
    return total.plus(getInvoiceLineNet(item.price, item.amount));
  }, new Decimal(0));
  return sum.toNumber();
}

export function getInvoiceTotals(net: number, vatRate: number) {
  const netAmount = new Decimal(net).toDecimalPlaces(2);
  const vat = netAmount.mul(vatRate).toDecimalPlaces(2);
  return { net: netAmount.toNumber(), vat: vat.toNumber(), gross: netAmount.plus(vat).toNumber() };
}

export function getReminderTotals(
  invoices: { net: number; vat: number; gross: number }[],
  noticeCosts: number,
  defaultInterest: number | null | undefined,
) {
  const sum = (amounts: number[]) =>
    amounts.reduce(
      (total, amount) => total.plus(new Decimal(amount).toDecimalPlaces(2)),
      new Decimal(0),
    );
  return {
    net: sum(invoices.map((invoice) => invoice.net)).toNumber(),
    vat: sum(invoices.map((invoice) => invoice.vat)).toNumber(),
    amountDue: sum([
      ...invoices.map((invoice) => invoice.gross),
      noticeCosts,
      defaultInterest ?? 0,
    ]).toNumber(),
  };
}
