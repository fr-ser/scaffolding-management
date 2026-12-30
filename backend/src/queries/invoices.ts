import { In } from "typeorm";

import { getAppDataSource } from "@/db";
import { Invoice } from "@/db/entities/invoice";
import { getVatRate } from "@/global/helpers";
import { getInvoiceNetSum, getInvoiceTotals } from "@/global/invoiceCalculations";
import { PaymentStatus } from "@/global/types/appTypes";
import { OpenInvoice, PaginationResponse } from "@/global/types/backendTypes";
import { getBusinessDate, getDaysBetween } from "@/helpers/dates";
import { ReportQuery } from "@/schemas/orders";

// Shared by the API, the tools of the AI assistants and the tasks.
// The callers check whether the user may see the sub-orders (`SUB_ORDERS_VIEW`).

/** A reminded invoice is still unpaid. The status "-" is not: it means that the invoice is not issued yet. */
export const UNPAID_STATUSES = [PaymentStatus.open, PaymentStatus.reminded];

/** All unpaid invoices, those with the earliest payment target first. */
export async function findOpenInvoices({
  skip,
  take,
}: ReportQuery): Promise<PaginationResponse<OpenInvoice>> {
  const [invoices, totalCount] = await getAppDataSource().manager.findAndCount(Invoice, {
    where: { status: In(UNPAID_STATUSES) },
    relations: { order: { client: true }, items: true, documents: { items: true } },
    order: { payment_target: "ASC", id: "ASC" },
    skip,
    take,
  });

  const today = getBusinessDate();
  return { data: invoices.map((invoice) => toOpenInvoice(invoice, today)), totalCount };
}

function toOpenInvoice(invoice: Invoice, today: string): OpenInvoice {
  const { order } = invoice;
  const { client } = order;
  // the client owes what the document says, also if the invoice was edited afterwards
  const document = invoice.documents[0];
  const { items, service_dates, client_reverse_vat } = document ?? {
    ...invoice,
    client_reverse_vat: client.reverse_vat,
  };
  const vatRate = client_reverse_vat ? 0 : getVatRate(service_dates[0]);
  return {
    invoice_id: invoice.id,
    document_id: document?.id ?? null,
    order_id: order.id,
    order_title: order.title,
    client_company_name: client.company_name ?? null,
    client_first_name: client.first_name ?? null,
    client_last_name: client.last_name ?? null,
    status: invoice.status,
    invoice_date: invoice.invoice_date,
    payment_target: invoice.payment_target,
    days_overdue: getDaysBetween(invoice.payment_target, today),
    gross_amount: getInvoiceTotals(getInvoiceNetSum(items), vatRate).gross,
  };
}
