import { EntityManager, In, Not } from "typeorm";

import { Invoice } from "@/db/entities/invoice";
import { OverdueNotice } from "@/db/entities/overdue_notice";
import { OverdueNoticePaymentStatus, PaymentStatus } from "@/global/types/appTypes";

// The statuses that follow from another change (see "Statuses" in the README).
// Everything else about a status is up to the user.

/** The invoices of an issued overdue notice are reminded, except those that are paid already. */
export async function markInvoicesAsReminded(manager: EntityManager, overdueNoticeId: number) {
  await updateUnpaidInvoices(manager, overdueNoticeId, PaymentStatus.reminded);
}

/** The client paid the overdue notice, and with it its invoices. */
export async function onOverdueNoticePaid(manager: EntityManager, overdueNoticeId: number) {
  const invoiceIds = await updateUnpaidInvoices(manager, overdueNoticeId, PaymentStatus.paid);
  // an invoice can be in several overdue notices, e.g. the first and the last one
  for (const invoiceId of invoiceIds) await onInvoicePaid(manager, invoiceId);
}

/** An overdue notice is settled once the last of its invoices is paid. */
export async function onInvoicePaid(manager: EntityManager, invoiceId: number) {
  const unpaidNotices = await manager.find(OverdueNotice, {
    select: { id: true },
    where: {
      payment_status: In([
        OverdueNoticePaymentStatus.open,
        OverdueNoticePaymentStatus.partiallyPaid,
      ]),
      invoice_documents: { invoice_id: invoiceId },
    },
  });
  for (const { id } of unpaidNotices) {
    const invoices = await findInvoices(manager, id);
    if (invoices.every(({ status }) => status === PaymentStatus.paid)) {
      await manager.update(OverdueNotice, id, { payment_status: OverdueNoticePaymentStatus.paid });
    }
  }
}

function findInvoices(manager: EntityManager, overdueNoticeId: number) {
  return manager.find(Invoice, {
    where: { documents: { overdue_notices: { id: overdueNoticeId } } },
  });
}

/** Returns the ids of the invoices that were not paid yet. */
async function updateUnpaidInvoices(
  manager: EntityManager,
  overdueNoticeId: number,
  status: PaymentStatus,
) {
  const ids = (await findInvoices(manager, overdueNoticeId)).map(({ id }) => id);
  const unpaid = await manager.findBy(Invoice, { id: In(ids), status: Not(PaymentStatus.paid) });
  const unpaidIds = unpaid.map(({ id }) => id);
  if (unpaidIds.length > 0) await manager.update(Invoice, unpaidIds, { status });
  return unpaidIds;
}
