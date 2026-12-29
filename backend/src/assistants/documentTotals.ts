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

function getItemTotals(
  document: { items: Parameters<typeof getInvoiceNetSum>[0]; client_reverse_vat?: boolean },
  vatDate: string,
) {
  return getInvoiceTotals(
    getInvoiceNetSum(document.items),
    document.client_reverse_vat ? 0 : getVatRate(vatDate),
  );
}
