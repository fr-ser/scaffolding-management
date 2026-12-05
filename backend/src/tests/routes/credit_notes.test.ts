import { mkdtempSync } from "node:fs";
import { rm } from "node:fs/promises";
import { Server } from "node:http";
import os from "node:os";
import path from "node:path";

import { Express } from "express";
import { DataSource } from "typeorm";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { closeDatabase, initializeAppDataSource } from "@/db";
import { CreditNote } from "@/db/entities/credit_note";
import { CreditNoteDocumentItem, InvoiceDocumentItem } from "@/db/entities/document_items";
import { CreditNoteDocument, InvoiceDocument } from "@/db/entities/documents";
import { CreditNoteItem } from "@/db/entities/order_items";
import { ArticleKind } from "@/global/types/appTypes";
import { ErrorCode } from "@/global/types/backendTypes";
import {
  CreditNote as CreditNoteData,
  InvoiceDocument as InvoiceDocumentData,
} from "@/global/types/entities";
import { getApp } from "@/main";
import { getRequest } from "@/tests/api-utils";
import { getCreditNote, getInvoiceDocument, getOrder } from "@/tests/factories";

describe("credit note routes", () => {
  let app: Express;
  let server: Server;
  let appDataSource: DataSource;
  const temporaryDirectory = mkdtempSync(path.join(os.tmpdir(), "test-"));

  beforeAll(async () => {
    appDataSource = await initializeAppDataSource(path.join(temporaryDirectory, "test.db"));
    await appDataSource.runMigrations({ transaction: "all" });

    app = getApp();
    server = await new Promise((resolve) => {
      const server = app.listen(0, () => resolve(server));
    });
  });

  afterAll(async () => {
    server.close();
    await closeDatabase();
    await rm(temporaryDirectory, { recursive: true });
  });

  test.each([
    ["null", null],
    ["an empty list", []],
    ["not an array", "invoice-1"],
    ["duplicate IDs", ["invoice-1", "invoice-1"]],
    ["a non-string entry", ["invoice-1", 2]],
  ])("rejects referenced invoice document IDs that are %s", async (_description, value) => {
    const creditNote = await getCreditNote({}, appDataSource);
    const count = await appDataSource.manager.count(CreditNote);
    const create = await fetch(
      getRequest(server, "api/orders/credit_notes", {
        method: "POST",
        body: {
          order_id: creditNote.order_id,
          status: creditNote.status,
          credit_date: "2024-02-20",
          items: [],
          referenced_invoice_document_ids: value,
        },
      }),
    );
    expect(create.status).toBe(400);
    expect((await create.json()).error.code).toBe(ErrorCode.INVALID_CREDIT_NOTE);
    expect(await appDataSource.manager.count(CreditNote)).toBe(count);

    const update = await fetch(
      getRequest(server, `api/orders/credit_notes/${creditNote.id}`, {
        method: "PATCH",
        body: { referenced_invoice_document_ids: value },
      }),
    );
    expect(update.status).toBe(400);
    expect((await update.json()).error.code).toBe(ErrorCode.INVALID_CREDIT_NOTE);
    const saved = await appDataSource.manager.findOneByOrFail(CreditNote, { id: creditNote.id });
    expect(saved.referenced_invoice_document_ids).toEqual(
      creditNote.referenced_invoice_document_ids,
    );
  });

  test("requires referenced invoice document IDs when creating a credit note", async () => {
    const creditNote = await getCreditNote({}, appDataSource);
    const count = await appDataSource.manager.count(CreditNote);
    const create = await fetch(
      getRequest(server, "api/orders/credit_notes", {
        method: "POST",
        body: {
          order_id: creditNote.order_id,
          status: creditNote.status,
          credit_date: "2024-02-20",
          items: [],
        },
      }),
    );
    expect(create.status).toBe(400);
    expect((await create.json()).error.code).toBe(ErrorCode.INVALID_CREDIT_NOTE);
    expect(await appDataSource.manager.count(CreditNote)).toBe(count);
  });

  test("accepts valid referenced invoice document IDs and allows omitting them on update", async () => {
    const creditNote = await getCreditNote(
      { referenced_invoice_document_ids: ["invoice-1"] },
      appDataSource,
    );
    for (const id of ["invoice-1", "invoice-2"]) {
      await getInvoiceDocument({ id, order_id: creditNote.order_id }, appDataSource);
    }
    const create = await fetch(
      getRequest(server, "api/orders/credit_notes", {
        method: "POST",
        body: {
          order_id: creditNote.order_id,
          status: creditNote.status,
          credit_date: "2024-02-20",
          items: [],
          referenced_invoice_document_ids: ["invoice-1"],
        },
      }),
    );
    expect(create.status).toBe(200);
    expect((await create.json()).referenced_invoice_document_ids).toEqual(["invoice-1"]);

    const partialUpdate = await fetch(
      getRequest(server, `api/orders/credit_notes/${creditNote.id}`, {
        method: "PATCH",
        body: { description: "Updated" },
      }),
    );
    expect(partialUpdate.status).toBe(200);
    expect((await partialUpdate.json()).referenced_invoice_document_ids).toEqual(["invoice-1"]);

    const update = await fetch(
      getRequest(server, `api/orders/credit_notes/${creditNote.id}`, {
        method: "PATCH",
        body: { referenced_invoice_document_ids: ["invoice-1", "invoice-2"] },
      }),
    );
    expect(update.status).toBe(200);
    const saved = await appDataSource.manager.findOneByOrFail(CreditNote, { id: creditNote.id });
    expect(saved.referenced_invoice_document_ids).toEqual(["invoice-1", "invoice-2"]);
  });

  test("rejects references to invoice documents that are not on the order", async () => {
    const creditNote = await getCreditNote({}, appDataSource);
    const ownInvoice = await getInvoiceDocument(
      { id: "own-invoice", order_id: creditNote.order_id },
      appDataSource,
    );
    await appDataSource.manager.update(CreditNote, creditNote.id, {
      referenced_invoice_document_ids: [ownInvoice.id],
    });
    const otherOrder = await getOrder({}, appDataSource);
    await getInvoiceDocument({ id: "other-invoice", order_id: otherOrder.id }, appDataSource);
    const count = await appDataSource.manager.count(CreditNote);

    for (const ids of [["unknown-invoice"], ["other-invoice"], [ownInvoice.id, "other-invoice"]]) {
      const create = await fetch(
        getRequest(server, "api/orders/credit_notes", {
          method: "POST",
          body: {
            order_id: creditNote.order_id,
            status: creditNote.status,
            credit_date: "2024-02-20",
            items: [],
            referenced_invoice_document_ids: ids,
          },
        }),
      );
      expect(create.status).toBe(400);
      expect((await create.json()).error.code).toBe(ErrorCode.CREDIT_NOTE_INVOICE_NOT_FOUND);

      const update = await fetch(
        getRequest(server, `api/orders/credit_notes/${creditNote.id}`, {
          method: "PATCH",
          body: { referenced_invoice_document_ids: ids },
        }),
      );
      expect(update.status).toBe(400);
      expect((await update.json()).error.code).toBe(ErrorCode.CREDIT_NOTE_INVOICE_NOT_FOUND);
    }

    // Moving the credit note to another order would leave its stored references behind.
    const move = await fetch(
      getRequest(server, `api/orders/credit_notes/${creditNote.id}`, {
        method: "PATCH",
        body: { order_id: otherOrder.id },
      }),
    );
    expect(move.status).toBe(400);
    expect((await move.json()).error.code).toBe(ErrorCode.CREDIT_NOTE_INVOICE_NOT_FOUND);

    expect(await appDataSource.manager.count(CreditNote)).toBe(count);
    expect(
      await appDataSource.manager.findOneByOrFail(CreditNote, { id: creditNote.id }),
    ).toMatchObject({
      order_id: creditNote.order_id,
      referenced_invoice_document_ids: [ownInvoice.id],
    });
  });

  test("allows partial updates of credit notes created without references", async () => {
    const creditNote = await getCreditNote({ referenced_invoice_document_ids: [] }, appDataSource);
    const update = await fetch(
      getRequest(server, `api/orders/credit_notes/${creditNote.id}`, {
        method: "PATCH",
        body: { description: "Updated", order_id: creditNote.order_id },
      }),
    );
    expect(update.status).toBe(200);
  });

  describe("documents", () => {
    let invoice: InvoiceDocumentData;
    let creditNote: CreditNoteData;
    const createDocument = () =>
      fetch(
        getRequest(server, `api/orders/credit_notes/${creditNote.id}/documents`, {
          method: "POST",
        }),
      );

    beforeAll(async () => {
      const order = await getOrder({ id: "credit-order" }, appDataSource);
      invoice = await getInvoiceDocument(
        {
          id: "credit-invoice",
          order_id: order.id,
          invoice_date: "2020-08-15",
          service_dates: ["2020-08-01"],
          items: [],
          client_postal_code: "12345",
        },
        appDataSource,
      );
      await appDataSource.manager.insert(InvoiceDocumentItem, {
        invoice_document_id: invoice.id,
        kind: ArticleKind.item,
        title: "Work",
        description: "Work description",
        unit: "m²",
        price: 10,
        amount: 2,
      });
      creditNote = await getCreditNote(
        { order, credit_date: "2024-02-20", referenced_invoice_document_ids: [] },
        appDataSource,
      );
      await appDataSource.manager.insert(CreditNoteItem, {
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
      const missing = await createDocument();
      expect(missing.status).toBe(400);
      expect((await missing.json()).error.code).toBe(ErrorCode.INVALID_CREDIT_NOTE);

      await appDataSource.manager.update(CreditNote, creditNote.id, {
        referenced_invoice_document_ids: ["unknown-invoice"],
      });
      const unknownInvoice = await createDocument();
      expect(unknownInvoice.status).toBe(400);
      expect((await unknownInvoice.json()).error.code).toBe(
        ErrorCode.CREDIT_NOTE_INVOICE_NOT_FOUND,
      );
      expect(
        await appDataSource.manager.count(CreditNoteDocument, {
          where: { credit_note_id: creditNote.id },
        }),
      ).toBe(0);
    });

    test("snapshots invoice references when issuing a document", async () => {
      await appDataSource.manager.update(CreditNote, creditNote.id, {
        referenced_invoice_document_ids: [invoice.id],
      });
      const response = await createDocument();
      expect(response.status).toBe(200);
      const document = await response.json();
      const references = [{ invoice_document_id: invoice.id, invoice_date: "2020-08-15" }];
      expect(document.invoice_references).toEqual(references);
      expect(
        await appDataSource.manager.count(CreditNoteDocumentItem, {
          where: { credit_note_document_id: document.id },
        }),
      ).toBe(1);

      await appDataSource.manager.update(InvoiceDocument, invoice.id, {
        invoice_date: "2021-01-01",
      });
      await appDataSource.manager.update(CreditNote, creditNote.id, {
        referenced_invoice_document_ids: [],
      });
      const saved = await appDataSource.manager.findOneByOrFail(CreditNoteDocument, {
        id: document.id,
      });
      expect(saved.invoice_references).toEqual(references);
    });
  });
});
