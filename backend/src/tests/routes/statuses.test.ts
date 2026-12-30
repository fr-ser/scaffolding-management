import { afterEach, describe, expect, test } from "vitest";

import { Invoice } from "@/db/entities/invoice";
import { Offer } from "@/db/entities/offer";
import { OverdueNotice } from "@/db/entities/overdue_notice";
import { OfferStatus, OverdueNoticePaymentStatus, PaymentStatus } from "@/global/types/appTypes";
import { InvoiceDocument } from "@/global/types/entities";
import { getOverdueInvoices } from "@/tasks/overdue_email/data";
import { useTestApp } from "@/tests/api-utils";
import { clearDatabase } from "@/tests/db";
import {
  getClient,
  getInvoice,
  getInvoiceDocument,
  getOffer,
  getOrder,
  getOverdueNotice,
} from "@/tests/factories";

describe("statuses that follow from another change", () => {
  const app = useTestApp();

  afterEach(() => clearDatabase(app.dataSource));

  const issue = async (path: string, id: number) => {
    const response = await app.send(`api/orders/${path}/${id}/documents`, { method: "POST" });
    expect(response.status).toBe(200);
  };
  const update = async (path: string, id: number, body: Record<string, unknown>) => {
    const response = await app.send(`api/orders/${path}/${id}`, { method: "PATCH", body });
    expect(response.status).toBe(200);
    return response.body;
  };
  const getInvoiceStatus = async (id: number) =>
    (await app.dataSource.manager.findOneByOrFail(Invoice, { id })).status;
  const getNoticeStatus = async (id: number) =>
    (await app.dataSource.manager.findOneByOrFail(OverdueNotice, { id })).payment_status;

  /** Issued invoices with the given statuses, all of one order. */
  async function getIssuedInvoices(...statuses: PaymentStatus[]) {
    const order = await getOrder({}, app.dataSource);
    const documents: InvoiceDocument[] = [];
    for (const [index, status] of statuses.entries()) {
      const invoice = await getInvoice({ order, status }, app.dataSource);
      documents.push(
        await getInvoiceDocument(
          { id: `2026-01-0${index + 1}`, order_id: order.id, invoice_id: invoice.id, items: [] },
          app.dataSource,
        ),
      );
    }
    return documents;
  }
  const getNotice = (documents: InvoiceDocument[], payment_status: OverdueNoticePaymentStatus) =>
    getOverdueNotice(
      { order_id: documents[0].order_id, invoice_documents: documents, payment_status },
      app.dataSource,
    );

  test.each([
    [OfferStatus.initial, OfferStatus.created],
    [OfferStatus.confirmed, OfferStatus.confirmed],
  ])("issuing an offer with the status %s sets it to %s", async (status, expected) => {
    const offer = await getOffer({ status }, app.dataSource);

    await issue("offers", offer.id);

    const { status: newStatus } = await app.dataSource.manager.findOneByOrFail(Offer, {
      id: offer.id,
    });
    expect(newStatus).toBe(expected);
  });

  test.each([
    [PaymentStatus.initial, PaymentStatus.open],
    [PaymentStatus.paid, PaymentStatus.paid],
  ])("issuing an invoice with the status %s sets it to %s", async (status, expected) => {
    const client = getClient({ postal_code: "12345" });
    const order = await getOrder({ client }, app.dataSource);
    const { body: invoice } = await app.send("api/orders/invoices", {
      method: "POST",
      body: {
        order_id: order.id,
        status,
        invoice_date: "2026-01-01",
        payment_target: "2026-01-08",
        service_dates: ["2026-01-01"],
        items: [
          { kind: "Artikel", title: "Work", description: "Text", unit: "m²", price: 1, amount: 1 },
        ],
      },
    });

    await issue("invoices", invoice.id);

    expect(await getInvoiceStatus(invoice.id)).toBe(expected);
  });

  test("issuing an overdue notice opens it and marks its unpaid invoices as reminded", async () => {
    const [open, paid, other] = await getIssuedInvoices(
      PaymentStatus.open,
      PaymentStatus.paid,
      PaymentStatus.open,
    );
    const notice = await getNotice([open, paid], OverdueNoticePaymentStatus.initial);

    await issue("overdue_notices", notice.id);

    expect(await getNoticeStatus(notice.id)).toBe(OverdueNoticePaymentStatus.open);
    expect(await getInvoiceStatus(open.invoice_id)).toBe(PaymentStatus.reminded);
    expect(await getInvoiceStatus(paid.invoice_id)).toBe(PaymentStatus.paid);
    expect(await getInvoiceStatus(other.invoice_id)).toBe(PaymentStatus.open);
  });

  test("issuing an overdue notice that is paid already does not remind of its invoices", async () => {
    const [invoice] = await getIssuedInvoices(PaymentStatus.open);
    const notice = await getNotice([invoice], OverdueNoticePaymentStatus.paid);

    await issue("overdue_notices", notice.id);

    expect(await getNoticeStatus(notice.id)).toBe(OverdueNoticePaymentStatus.paid);
    expect(await getInvoiceStatus(invoice.invoice_id)).toBe(PaymentStatus.open);
  });

  test("an overdue notice is paid once all its invoices are", async () => {
    const [first, second] = await getIssuedInvoices(PaymentStatus.reminded, PaymentStatus.reminded);
    const notice = await getNotice([first, second], OverdueNoticePaymentStatus.partiallyPaid);
    const firstOnly = await getNotice([first], OverdueNoticePaymentStatus.open);
    const notIssued = await getNotice([first], OverdueNoticePaymentStatus.initial);

    await update("invoices", first.invoice_id, { status: PaymentStatus.paid });
    expect(await getNoticeStatus(notice.id)).toBe(OverdueNoticePaymentStatus.partiallyPaid);
    expect(await getNoticeStatus(firstOnly.id)).toBe(OverdueNoticePaymentStatus.paid);
    expect(await getNoticeStatus(notIssued.id)).toBe(OverdueNoticePaymentStatus.initial);

    await update("invoices", second.invoice_id, { status: PaymentStatus.paid });
    expect(await getNoticeStatus(notice.id)).toBe(OverdueNoticePaymentStatus.paid);
  });

  test("saving an invoice that was paid before leaves its overdue notice as the user set it", async () => {
    const [invoice] = await getIssuedInvoices(PaymentStatus.paid);
    const notice = await getNotice([invoice], OverdueNoticePaymentStatus.partiallyPaid);

    await update("invoices", invoice.invoice_id, {
      status: PaymentStatus.paid,
      description: "Changed",
    });

    expect(await getNoticeStatus(notice.id)).toBe(OverdueNoticePaymentStatus.partiallyPaid);
  });

  test("paying an overdue notice pays its invoices and so their other overdue notices", async () => {
    const [invoice] = await getIssuedInvoices(PaymentStatus.reminded);
    const firstNotice = await getNotice([invoice], OverdueNoticePaymentStatus.open);
    const lastNotice = await getNotice([invoice], OverdueNoticePaymentStatus.open);

    const response = await update("overdue_notices", lastNotice.id, {
      payment_status: OverdueNoticePaymentStatus.paid,
    });

    expect(response).toMatchObject({ payment_status: OverdueNoticePaymentStatus.paid });
    expect(await getInvoiceStatus(invoice.invoice_id)).toBe(PaymentStatus.paid);
    expect(await getNoticeStatus(firstNotice.id)).toBe(OverdueNoticePaymentStatus.paid);
  });

  test("the overdue email also lists reminded invoices", async () => {
    const reminded = await getInvoice({ status: PaymentStatus.reminded }, app.dataSource);
    await getInvoice({ status: PaymentStatus.paid }, app.dataSource);

    expect(await getOverdueInvoices(app.dataSource)).toMatchObject([{ id: reminded.id }]);
  });
});
