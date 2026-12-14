import { describe, expect, test } from "vitest";

import { OverdueNoticeDocument } from "@/db/entities/documents";
import { ErrorCode } from "@/global/types/backendTypes";
import { apiError, useTestApp } from "@/tests/api-utils";
import { getInvoiceDocument, getOverdueNotice, getOverdueNoticeDocument } from "@/tests/factories";

describe("overdue notice document routes", () => {
  const app = useTestApp();

  const createDocument = (overdueNoticeId: number) =>
    app.send(`api/orders/overdue_notices/${overdueNoticeId}/documents`, { method: "POST" });

  test("creates a new overdue notice document with correct ID when one already exists", async () => {
    await app.dataSource.manager.clear(OverdueNoticeDocument);
    await getOverdueNoticeDocument({ id: "M2025-11-01" }, app.dataSource);
    const invoiceDocument = await getInvoiceDocument(
      { id: "overdue-document-invoice" },
      app.dataSource,
    );
    const overdueNotice = await getOverdueNotice(
      {
        notice_date: "2025-11-12",
        order_id: invoiceDocument.order_id,
        invoice_documents: [invoiceDocument],
      },
      app.dataSource,
    );

    const response = await createDocument(overdueNotice.id);

    expect(response).toMatchObject({ status: 200, body: { id: "M2025-11-02" } });
  });

  test("returns conflict when creating a second document for the same overdue notice", async () => {
    const invoiceDocument = await getInvoiceDocument(
      { id: "duplicate-document-invoice" },
      app.dataSource,
    );
    const overdueNotice = await getOverdueNotice(
      { order_id: invoiceDocument.order_id, invoice_documents: [invoiceDocument] },
      app.dataSource,
    );
    await getOverdueNoticeDocument(
      { overdue_notice_id: overdueNotice.id, invoice_documents: [invoiceDocument] },
      app.dataSource,
    );

    const response = await createDocument(overdueNotice.id);

    expect(response).toMatchObject(apiError(ErrorCode.DUPLICATE_DOCUMENT, 409));
  });
});
