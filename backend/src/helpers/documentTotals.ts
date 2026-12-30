import { Client } from "@/db/entities/client";
import { CreditNote } from "@/db/entities/credit_note";
import { Invoice } from "@/db/entities/invoice";
import { Offer } from "@/db/entities/offer";
import { Order } from "@/db/entities/order";
import { getVatRate, neverFunction } from "@/global/helpers";
import { getInvoiceNetSum, getInvoiceTotals } from "@/global/invoiceCalculations";
import { DocumentKind } from "@/global/types/appTypes";
import { AnyDocument } from "@/global/types/backendTypes";
import { calculateReminderTotals } from "@/pdf/reminder";

/** The amounts that the PDF of the document shows, so that assistants do not calculate them on their own. */
export function getDocumentTotals({ kind, document }: AnyDocument) {
  switch (kind) {
    case DocumentKind.overdueNotice:
      return calculateReminderTotals(document);
    case DocumentKind.offer:
      return getItemTotals(document, document.offer_date);
    case DocumentKind.invoice:
      return getItemTotals(document, document.service_dates[0]);
    case DocumentKind.creditNote:
      return getItemTotals(document, document.credit_date);
    default:
      return neverFunction(kind);
  }
}

/** The date that decides about the VAT rate. */
export const getVatDate = {
  offer: ({ offer_date }: Offer) => offer_date,
  invoice: ({ service_dates }: Invoice) => service_dates[0],
  creditNote: ({ credit_date }: CreditNote) => credit_date,
};

/** The amounts of an offer, invoice or credit note, which its document gets when it is issued now. */
export const getSubOrderTotals = (
  items: Items,
  client: Pick<Client, "reverse_vat">,
  vatDate: string,
) => getItemTotals({ items, client_reverse_vat: client.reverse_vat }, vatDate);

/**
 * Adds the amounts to the offers, invoices and credit notes of an order.
 * An order without them, as the user may not see them, stays as it is.
 */
export function addSubOrderTotals(order: Order) {
  const addTotals =
    <SubOrder extends { items: Items }>(getDate: (subOrder: SubOrder) => string) =>
    (subOrder: SubOrder) => ({
      ...subOrder,
      totals: getSubOrderTotals(subOrder.items, order.client, getDate(subOrder)),
    });
  return {
    ...order,
    offers: order.offers?.map(addTotals(getVatDate.offer)),
    invoices: order.invoices?.map(addTotals(getVatDate.invoice)),
    credit_notes: order.credit_notes?.map(addTotals(getVatDate.creditNote)),
  };
}

type Items = Parameters<typeof getInvoiceNetSum>[0];

function getItemTotals(document: { items: Items; client_reverse_vat?: boolean }, vatDate: string) {
  return getInvoiceTotals(
    getInvoiceNetSum(document.items),
    document.client_reverse_vat ? 0 : getVatRate(vatDate),
  );
}
