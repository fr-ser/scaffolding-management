import { describe, expect, test } from "vitest";

import { OverdueNotice as DbOverdueNotice } from "@/db/entities/overdue_notice";
import { OverdueNoticeLevel, OverdueNoticePaymentStatus } from "@/global/types/appTypes";
import { ErrorCode } from "@/global/types/backendTypes";
import { OverdueNotice } from "@/global/types/entities";
import { apiError, useTestApp } from "@/tests/api-utils";
import { getInvoiceDocument, getOrder, getOverdueNotice } from "@/tests/factories";

describe("overdue notice routes", () => {
  const app = useTestApp();

  let invoiceCounter = 0;
  const nextInvoiceId = () => `overdue-test-invoice-${++invoiceCounter}`;

  const create = (orderId: string, invoiceDocuments: unknown) =>
    app.send("api/orders/overdue_notices", {
      method: "POST",
      body: {
        order_id: orderId,
        notice_date: "2021-01-01",
        payments_until: "2022-01-02",
        payment_target: "2022-01-03",
        payment_status: OverdueNoticePaymentStatus.initial,
        notice_level: OverdueNoticeLevel.first,
        notice_costs: 1,
        invoice_documents: invoiceDocuments,
      },
    });

  const update = (overdueNotice: OverdueNotice, body: Record<string, unknown>) =>
    app.send(`api/orders/overdue_notices/${overdueNotice.id}`, { method: "PATCH", body });

  const countOverdueNotices = () => app.dataSource.manager.count(DbOverdueNotice);

  async function getLinkedInvoiceDocumentIds(id: number) {
    const overdueNotice = await app.dataSource.manager.findOneOrFail(DbOverdueNotice, {
      where: { id },
      relations: { invoice_documents: true },
    });
    return overdueNotice.invoice_documents.map((document) => document.id);
  }

  test("links the given invoice documents when creating an overdue notice", async () => {
    const order = await getOrder({}, app.dataSource);
    const invoiceDocument = await getInvoiceDocument({ order_id: order.id }, app.dataSource);

    const response = await create(order.id, [invoiceDocument.id]);

    expect(response.status).toBe(200);
    expect(await getLinkedInvoiceDocumentIds(response.body.id)).toEqual([invoiceDocument.id]);
  });

  test.each([[[]], [["invoice-a", "invoice-a"]], [[""]], [undefined]])(
    "rejects invalid invoice documents %j",
    async (value) => {
      const invoiceDocument = await getInvoiceDocument({ id: nextInvoiceId() }, app.dataSource);
      const overdueNotice = await getOverdueNotice(
        { order_id: invoiceDocument.order_id, invoice_documents: [invoiceDocument] },
        app.dataSource,
      );
      const count = await countOverdueNotices();
      const invalid = apiError(ErrorCode.INVALID_OVERDUE_NOTICE);

      expect(await create(overdueNotice.order_id, value)).toMatchObject(invalid);
      expect(await countOverdueNotices()).toBe(count);

      if (value === undefined) return; // Omitting the field is allowed on update.
      expect(await update(overdueNotice, { invoice_documents: value })).toMatchObject(invalid);
      expect(await getLinkedInvoiceDocumentIds(overdueNotice.id)).toEqual([invoiceDocument.id]);
    },
  );

  test("rejects invoice documents of another order", async () => {
    const ownInvoice = await getInvoiceDocument({ id: nextInvoiceId() }, app.dataSource);
    const otherInvoice = await getInvoiceDocument({ id: nextInvoiceId() }, app.dataSource);
    const overdueNotice = await getOverdueNotice(
      { order_id: ownInvoice.order_id, invoice_documents: [ownInvoice] },
      app.dataSource,
    );
    const count = await countOverdueNotices();
    const notFound = apiError(ErrorCode.OVERDUE_NOTICE_INVOICE_NOT_FOUND);

    for (const ids of [["unknown-invoice"], [otherInvoice.id], [ownInvoice.id, otherInvoice.id]]) {
      expect(await create(overdueNotice.order_id, ids)).toMatchObject(notFound);
      expect(await update(overdueNotice, { invoice_documents: ids })).toMatchObject(notFound);
    }

    // Moving the overdue notice to another order would leave its invoice documents behind.
    expect(await update(overdueNotice, { order_id: otherInvoice.order_id })).toMatchObject(
      notFound,
    );

    expect(await countOverdueNotices()).toBe(count);
    expect(
      await app.dataSource.manager.findOneByOrFail(DbOverdueNotice, { id: overdueNotice.id }),
    ).toMatchObject({ order_id: ownInvoice.order_id });
    expect(await getLinkedInvoiceDocumentIds(overdueNotice.id)).toEqual([ownInvoice.id]);
  });

  test("replaces the invoice documents on update", async () => {
    const firstInvoice = await getInvoiceDocument({ id: nextInvoiceId() }, app.dataSource);
    const secondInvoice = await getInvoiceDocument(
      { id: nextInvoiceId(), order_id: firstInvoice.order_id },
      app.dataSource,
    );
    const overdueNotice = await getOverdueNotice(
      { order_id: firstInvoice.order_id, invoice_documents: [firstInvoice] },
      app.dataSource,
    );

    const response = await update(overdueNotice, { invoice_documents: [secondInvoice.id] });

    expect(response.status).toBe(200);
    expect(response.body.invoice_documents.map((document: { id: string }) => document.id)).toEqual([
      secondInvoice.id,
    ]);
    expect(await getLinkedInvoiceDocumentIds(overdueNotice.id)).toEqual([secondInvoice.id]);
  });
});
