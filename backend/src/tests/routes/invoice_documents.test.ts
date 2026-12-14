import { describe, expect, test } from "vitest";

import { InvoiceItem } from "@/db/entities/order_items";
import { ArticleKind } from "@/global/types/appTypes";
import { ErrorCode } from "@/global/types/backendTypes";
import { apiError, useTestApp } from "@/tests/api-utils";
import {
  getClient,
  getCreditNote,
  getCreditNoteDocument,
  getInvoice,
  getInvoiceDocument,
  getOrder,
  getOverdueNotice,
} from "@/tests/factories";

describe("invoiceDocuments routes", () => {
  const app = useTestApp();

  const deleteDocument = (id: string) =>
    app.send(`api/documents/invoices/${id}`, { method: "DELETE" });

  test("cannot delete not existing entity", async () => {
    expect(await deleteDocument("abc")).toMatchObject(apiError(ErrorCode.ENTITY_NOT_FOUND));
  });

  test("cannot delete invoice document used in overdueNotice", async () => {
    const invoiceDocument = await getInvoiceDocument({}, app.dataSource);
    await getOverdueNotice({ invoice_documents: [invoiceDocument] }, app.dataSource);

    expect(await deleteDocument(invoiceDocument.id)).toMatchObject(
      apiError(ErrorCode.FK_CONSTRAINT_OVERDUE_NOTICE),
    );
  });

  test("can delete invoice document referenced only by a credit note without document", async () => {
    const invoiceDocument = await getInvoiceDocument(
      { id: "inv-ref-cn", items: [] },
      app.dataSource,
    );
    const creditNote = await getCreditNote(
      {
        order_id: invoiceDocument.order_id,
        referenced_invoice_document_ids: [invoiceDocument.id],
      },
      app.dataSource,
    );

    expect((await deleteDocument(invoiceDocument.id)).status).toBe(200);

    const createDocument = await app.send(`api/orders/credit_notes/${creditNote.id}/documents`, {
      method: "POST",
    });
    expect(createDocument).toMatchObject(apiError(ErrorCode.CREDIT_NOTE_INVOICE_NOT_FOUND));
  });

  test("cannot delete invoice document referenced by a credit note document", async () => {
    const invoiceDocument = await getInvoiceDocument(
      { id: "inv-ref-cn-doc", items: [] },
      app.dataSource,
    );
    await getCreditNoteDocument(
      {
        id: "cn-doc-ref",
        order_id: invoiceDocument.order_id,
        invoice_references: [
          { invoice_document_id: invoiceDocument.id, invoice_date: invoiceDocument.invoice_date },
        ],
      },
      app.dataSource,
    );

    expect(await deleteDocument(invoiceDocument.id)).toMatchObject(
      apiError(ErrorCode.FK_CONSTRAINT_CREDIT_NOTE_DOCUMENT),
    );
  });

  test("creates invoice document snapshotting client country, vat_id and reverse_vat", async () => {
    const client = getClient({ country: "AT", vat_id: "ATU12345678", reverse_vat: true });
    const order = await getOrder({ client }, app.dataSource);
    const invoice = await getInvoice({ order }, app.dataSource);
    await app.dataSource.manager.insert(InvoiceItem, {
      invoice_id: invoice.id,
      kind: ArticleKind.item,
      title: "Work",
      description: "Service",
      unit: "m²",
      price: 10,
      amount: 1,
    });

    const response = await app.send(`api/orders/invoices/${invoice.id}/documents`, {
      method: "POST",
    });

    expect(response).toMatchObject({
      status: 200,
      body: { client_country: "AT", client_vat_id: "ATU12345678", client_reverse_vat: true },
    });
    expect(response.body).not.toHaveProperty("reverse_vat");
  });
});
