import { beforeAll, describe, expect, test } from "vitest";

import { CreditNote } from "@/db/entities/credit_note";
import { CreditNoteDocumentItem } from "@/db/entities/document_items";
import { CreditNoteDocument, InvoiceDocument } from "@/db/entities/documents";
import { CreditNoteItem } from "@/db/entities/order_items";
import { ArticleKind } from "@/global/types/appTypes";
import { ErrorCode } from "@/global/types/backendTypes";
import {
  CreditNote as CreditNoteData,
  InvoiceDocument as InvoiceDocumentData,
} from "@/global/types/entities";
import { apiError, useTestApp } from "@/tests/api-utils";
import {
  getCreditNote,
  getInvoiceDocument,
  getOrder,
  saveEInvoiceDocument,
} from "@/tests/factories";

describe("credit note routes", () => {
  const app = useTestApp();

  const create = (creditNote: CreditNoteData, body: Record<string, unknown> = {}) =>
    app.send("api/orders/credit_notes", {
      method: "POST",
      body: {
        order_id: creditNote.order_id,
        status: creditNote.status,
        credit_date: "2024-02-20",
        items: [],
        ...body,
      },
    });

  const update = (creditNote: CreditNoteData, body: Record<string, unknown>) =>
    app.send(`api/orders/credit_notes/${creditNote.id}`, { method: "PATCH", body });

  const findCreditNote = (id: number) => app.dataSource.manager.findOneByOrFail(CreditNote, { id });

  const countCreditNotes = () => app.dataSource.manager.count(CreditNote);

  test.each([
    ["null", null],
    ["an empty list", []],
    ["not an array", "invoice-1"],
    ["duplicate IDs", ["invoice-1", "invoice-1"]],
    ["a non-string entry", ["invoice-1", 2]],
  ])("rejects referenced invoice document IDs that are %s", async (_description, value) => {
    const creditNote = await getCreditNote({}, app.dataSource);
    const count = await countCreditNotes();
    const body = { referenced_invoice_document_ids: value };

    expect(await create(creditNote, body)).toMatchObject(apiError(ErrorCode.INVALID_CREDIT_NOTE));
    expect(await countCreditNotes()).toBe(count);

    expect(await update(creditNote, body)).toMatchObject(apiError(ErrorCode.INVALID_CREDIT_NOTE));
    expect((await findCreditNote(creditNote.id)).referenced_invoice_document_ids).toEqual(
      creditNote.referenced_invoice_document_ids,
    );
  });

  test("requires referenced invoice document IDs when creating a credit note", async () => {
    const creditNote = await getCreditNote({}, app.dataSource);
    const count = await countCreditNotes();

    expect(await create(creditNote)).toMatchObject(apiError(ErrorCode.INVALID_CREDIT_NOTE));
    expect(await countCreditNotes()).toBe(count);
  });

  test("accepts valid referenced invoice document IDs and allows omitting them on update", async () => {
    const creditNote = await getCreditNote(
      { referenced_invoice_document_ids: ["invoice-1"] },
      app.dataSource,
    );
    for (const id of ["invoice-1", "invoice-2"]) {
      await getInvoiceDocument({ id, order_id: creditNote.order_id }, app.dataSource);
    }

    expect(
      await create(creditNote, { referenced_invoice_document_ids: ["invoice-1"] }),
    ).toMatchObject({ status: 200, body: { referenced_invoice_document_ids: ["invoice-1"] } });

    expect(await update(creditNote, { description: "Updated" })).toMatchObject({
      status: 200,
      body: { referenced_invoice_document_ids: ["invoice-1"] },
    });

    const ids = ["invoice-1", "invoice-2"];
    expect((await update(creditNote, { referenced_invoice_document_ids: ids })).status).toBe(200);
    expect((await findCreditNote(creditNote.id)).referenced_invoice_document_ids).toEqual(ids);
  });

  test("rejects references to invoice documents that are not on the order", async () => {
    const creditNote = await getCreditNote({}, app.dataSource);
    const ownInvoice = await getInvoiceDocument(
      { id: "own-invoice", order_id: creditNote.order_id },
      app.dataSource,
    );
    await app.dataSource.manager.update(CreditNote, creditNote.id, {
      referenced_invoice_document_ids: [ownInvoice.id],
    });
    const otherOrder = await getOrder({}, app.dataSource);
    await getInvoiceDocument({ id: "other-invoice", order_id: otherOrder.id }, app.dataSource);
    const count = await countCreditNotes();
    const notFound = apiError(ErrorCode.CREDIT_NOTE_INVOICE_NOT_FOUND);

    for (const ids of [["unknown-invoice"], ["other-invoice"], [ownInvoice.id, "other-invoice"]]) {
      const body = { referenced_invoice_document_ids: ids };
      expect(await create(creditNote, body)).toMatchObject(notFound);
      expect(await update(creditNote, body)).toMatchObject(notFound);
    }

    // Moving the credit note to another order would leave its stored references behind.
    expect(await update(creditNote, { order_id: otherOrder.id })).toMatchObject(notFound);

    expect(await countCreditNotes()).toBe(count);
    expect(await findCreditNote(creditNote.id)).toMatchObject({
      order_id: creditNote.order_id,
      referenced_invoice_document_ids: [ownInvoice.id],
    });
  });

  test("allows partial updates of credit notes created without references", async () => {
    const creditNote = await getCreditNote({ referenced_invoice_document_ids: [] }, app.dataSource);
    const response = await update(creditNote, {
      description: "Updated",
      order_id: creditNote.order_id,
    });
    expect(response.status).toBe(200);
  });

  describe("documents", () => {
    let invoice: InvoiceDocumentData;
    let creditNote: CreditNoteData;
    const createDocument = () =>
      app.send(`api/orders/credit_notes/${creditNote.id}/documents`, { method: "POST" });
    const countDocuments = () =>
      app.dataSource.manager.countBy(CreditNoteDocument, { credit_note_id: creditNote.id });
    const setReferences = (ids: string[]) =>
      app.dataSource.manager.update(CreditNote, creditNote.id, {
        referenced_invoice_document_ids: ids,
      });

    beforeAll(async () => {
      const order = await getOrder({ id: "credit-order" }, app.dataSource);
      invoice = await saveEInvoiceDocument(app.dataSource, {
        id: "credit-invoice",
        order_id: order.id,
        invoice_date: "2020-08-15",
        service_dates: ["2020-08-01"],
      });
      creditNote = await getCreditNote(
        { order, credit_date: "2024-02-20", referenced_invoice_document_ids: [] },
        app.dataSource,
      );
      await app.dataSource.manager.insert(CreditNoteItem, {
        credit_note_id: creditNote.id,
        kind: ArticleKind.item,
        title: "Work",
        description: "Work description",
        unit: "m²",
        price: -10,
        amount: 2,
      });
    });

    test("rejects documents without existing invoice references", async () => {
      expect(await createDocument()).toMatchObject(apiError(ErrorCode.INVALID_CREDIT_NOTE));

      await setReferences(["unknown-invoice"]);
      expect(await createDocument()).toMatchObject(
        apiError(ErrorCode.CREDIT_NOTE_INVOICE_NOT_FOUND),
      );
      expect(await countDocuments()).toBe(0);
    });

    test("snapshots invoice references when issuing a document", async () => {
      await setReferences([invoice.id]);
      const response = await createDocument();
      const references = [{ invoice_document_id: invoice.id, invoice_date: "2020-08-15" }];
      expect(response.status).toBe(200);
      expect(response.body.invoice_references).toEqual(references);
      const documentId = response.body.id;
      expect(
        await app.dataSource.manager.count(CreditNoteDocumentItem, {
          where: { credit_note_document_id: documentId },
        }),
      ).toBe(1);

      await app.dataSource.manager.update(InvoiceDocument, invoice.id, {
        invoice_date: "2021-01-01",
      });
      await setReferences([]);
      const saved = await app.dataSource.manager.findOneByOrFail(CreditNoteDocument, {
        id: documentId,
      });
      expect(saved.invoice_references).toEqual(references);
    });

    test("returns conflict when creating a second document for the same credit note", async () => {
      await setReferences([invoice.id]);
      await createDocument();

      expect(await createDocument()).toMatchObject(apiError(ErrorCode.DUPLICATE_DOCUMENT, 409));
      expect(await countDocuments()).toBe(1);
    });
  });
});
