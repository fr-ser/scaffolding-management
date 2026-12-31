import { OfferStatus, OverdueNoticePaymentStatus, PaymentStatus } from "@/global/types/appTypes";
import { getBusinessDate } from "@/helpers/dates";

/**
 * What counts as overdue (see "Overdue" in the README of the repository), for the report and the weekly email.
 * Each entry is a condition with its parameters, for a query that uses the key as the alias of the table.
 */
export function getOverdueConditions() {
  // business dates refer to German local time, while SQLite's date('now') is UTC
  const today = getBusinessDate();
  return {
    offers: [
      "offers.status = :overdueOfferStatus AND offers.offer_valid_until < :today",
      { overdueOfferStatus: OfferStatus.created, today },
    ],
    invoices: [
      "invoices.status = :overdueInvoiceStatus AND invoices.payment_target < :today",
      { overdueInvoiceStatus: PaymentStatus.open, today },
    ],
    overdue_notices: [
      "overdue_notices.payment_status IN (:...overdueNoticeStatuses) AND overdue_notices.payment_target < :today",
      {
        overdueNoticeStatuses: [
          OverdueNoticePaymentStatus.open,
          OverdueNoticePaymentStatus.partiallyPaid,
        ],
        today,
      },
    ],
  } satisfies Record<string, [condition: string, parameters: object]>;
}
