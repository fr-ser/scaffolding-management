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

/**
 * Adds the amounts to the offers, invoices and credit notes of an order, which their documents get when they are issued now.
 * An order without them, as the user may not see them, stays as it is.
 */
export function addSubOrderTotals(order: Order) {
  const addTotals =
    <SubOrder extends { items: Items }>(getVatDate: (subOrder: SubOrder) => string) =>
    (subOrder: SubOrder) => ({
      ...subOrder,
      totals: getItemTotals(
        { items: subOrder.items, client_reverse_vat: order.client.reverse_vat },
        getVatDate(subOrder),
      ),
    });
  return {
    ...order,
    offers: order.offers?.map(addTotals(({ offer_date }) => offer_date)),
    invoices: order.invoices?.map(addTotals(({ service_dates }) => service_dates[0])),
    credit_notes: order.credit_notes?.map(addTotals(({ credit_date }) => credit_date)),
  };
}

type Items = Parameters<typeof getInvoiceNetSum>[0];

function getItemTotals(document: { items: Items; client_reverse_vat?: boolean }, vatDate: string) {
  return getInvoiceTotals(
    getInvoiceNetSum(document.items),
    document.client_reverse_vat ? 0 : getVatRate(vatDate),
  );
}
