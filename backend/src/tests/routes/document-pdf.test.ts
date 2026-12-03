import { mkdtempSync } from "node:fs";
import { readFile, rm } from "node:fs/promises";
import { Server } from "node:http";
import os from "node:os";
import path from "node:path";

import { Express } from "express";
import { DataSource } from "typeorm";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";

import { closeDatabase, initializeAppDataSource } from "@/db";
import { CreditNote } from "@/db/entities/credit_note";
import { CreditNoteDocumentItem, InvoiceDocumentItem } from "@/db/entities/document_items";
import { CreditNoteDocument, InvoiceDocument } from "@/db/entities/documents";
import { CreditNoteItem } from "@/db/entities/order_items";
import { DocumentKind } from "@/global/types/appTypes";
import { ArticleKind } from "@/global/types/appTypes";
import {
  CreditNote as CreditNoteData,
  CreditNoteDocument as CreditNoteDocumentData,
  InvoiceDocument as InvoiceDocumentData,
} from "@/global/types/entities";
import { getApp } from "@/main";
import { CreditNoteInvoiceReferences1786000000000 } from "@/migrations/1786000000000-credit-note-invoice-references";
import { getFilesInFolder, uploadFile } from "@/services/dropbox";
import { sendMail } from "@/services/email";
import { backupDocuments } from "@/tasks/backup/document_backup";
import { getRequest } from "@/tests/api-utils";
import { getCreditNote, getInvoiceDocument, getOfferDocument, getOrder } from "@/tests/factories";

vi.mock("@/services/email", () => ({ sendMail: vi.fn() }));
vi.mock("@/services/dropbox", () => ({
  getFilesInFolder: vi.fn().mockResolvedValue([]),
  renameFile: vi.fn(),
  uploadFile: vi.fn(),
}));

describe("invoice PDF delivery", () => {
  let app: Express;
  let server: Server;
  let dataSource: DataSource;
  const directory = mkdtempSync(path.join(os.tmpdir(), "invoice-pdf-test-"));

  beforeAll(async () => {
    dataSource = await initializeAppDataSource(path.join(directory, "test.db"));
    await dataSource.runMigrations({ transaction: "all" });
    const runner = dataSource.createQueryRunner();
    if (!(await runner.hasColumn("credit_note_document", "invoice_references"))) {
      await new CreditNoteInvoiceReferences1786000000000().up(runner);
    }
    await runner.release();
    app = getApp();
    server = await new Promise((resolve) => {
      const instance = app.listen(0, () => resolve(instance));
    });
  });

  afterAll(async () => {
    server.close();
    await closeDatabase();
    await rm(directory, { recursive: true });
  });

  test("downloads and emails hybrid invoices, while combined PDFs remain visual-only", async () => {
    const invoice = await getInvoiceDocument(
      { client_postal_code: "12345", service_dates: ["2024-01-01"] },
      dataSource,
    );
    const item = invoice.items[1];
    await dataSource.manager.insert(InvoiceDocumentItem, {
      invoice_document_id: invoice.id,
      kind: item.kind,
      title: item.title,
      description: item.description,
      unit: "m²",
      price: item.price,
      amount: item.amount,
    });
    const offer = await getOfferDocument({ id: "offer_id" }, dataSource);
    const invoicePayload = { kind: DocumentKind.invoice, id: invoice.id };
    const download = async (payload: { kind: DocumentKind; id: string }[]) => {
      const request = getRequest(server, "api/documents/pdf-download", { method: "POST" });
      request.headers.set("Content-Type", "application/json");
      return fetch(new Request(request, { body: JSON.stringify(payload) }));
    };

    const single = await download([invoicePayload]);
    expect(single.status).toBe(200);
    expect(single.headers.get("content-disposition")).toContain("_ZUGFeRD.pdf");
    expect(Buffer.from(await single.arrayBuffer()).toString("latin1")).toContain("factur-x.xml");

    const combined = await download([invoicePayload, { kind: DocumentKind.offer, id: offer.id }]);
    expect(combined.status).toBe(200);
    expect(Buffer.from(await combined.arrayBuffer()).toString("latin1")).not.toContain(
      "factur-x.xml",
    );

    const form = new FormData();
    form.set(
      "payload",
      JSON.stringify({
        ...invoicePayload,
        recipient: "buyer@example.com",
        subject: "Invoice",
        message: "Invoice",
        attachmentName: "invoice.pdf",
      }),
    );
    const request = getRequest(server, "api/documents/send-email", { method: "POST" });
    const response = await fetch(new Request(request, { body: form }));
    expect(response.status).toBe(201);
    const attachments = vi.mocked(sendMail).mock.calls[0][3]!;
    expect(Buffer.from(attachments[0].content!, "base64").toString("latin1")).toContain(
      "factur-x.xml",
    );
  });

  test("backs up invoices with their embedded XML", async () => {
    let invoicePdf: Buffer | undefined;
    vi.mocked(uploadFile).mockImplementation(async (remotePath, localPath) => {
      if (remotePath.endsWith("/document_id")) invoicePdf = await readFile(localPath);
    });
    await backupDocuments(dataSource);
    expect(invoicePdf?.toString("latin1")).toContain("factur-x.xml");
  });

  describe("credit notes", () => {
    let invoice: InvoiceDocumentData;
    let creditNote: CreditNoteData;
    let document: CreditNoteDocumentData;
    const payload = () => ({ kind: DocumentKind.creditNote, id: document.id });
    const createDocument = () =>
      fetch(
        getRequest(server, `api/orders/credit_notes/${creditNote.id}/documents`, {
          method: "POST",
        }),
      );
    // Only back up documents created by these tests, not every document in the test database.
    const backupRecentDocuments = () => {
      const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().split("T")[0];
      vi.mocked(getFilesInFolder).mockResolvedValueOnce([yesterday]);
      return backupDocuments(dataSource);
    };

    beforeAll(async () => {
      const order = await getOrder({ id: "credit-order" }, dataSource);
      invoice = await getInvoiceDocument(
        {
          id: "credit-invoice",
          order_id: order.id,
          invoice_date: "2020-08-15",
          service_dates: ["2020-08-01"],
          items: [],
          client_postal_code: "12345",
        },
        dataSource,
      );
      await dataSource.manager.insert(InvoiceDocumentItem, {
        invoice_document_id: invoice.id,
        kind: ArticleKind.item,
        title: "Work",
        description: "Work description",
        unit: "m2",
        price: 10,
        amount: 2,
      });
      creditNote = await getCreditNote(
        { order, credit_date: "2024-02-20", referenced_invoice_document_ids: [] },
        dataSource,
      );
      await dataSource.manager.insert(CreditNoteItem, {
        credit_note_id: creditNote.id,
        kind: ArticleKind.item,
        title: "Work",
        description: "Work description",
        unit: "m2",
        price: -10,
        amount: 2,
      });
    });

    test("rejects credit note documents without existing invoice references", async () => {
      const missing = await createDocument();
      expect(missing.status).toBe(400);
      expect((await missing.json()).error.code).toBe("INVALID_CREDIT_NOTE");

      await dataSource.manager.update(CreditNote, creditNote.id, {
        referenced_invoice_document_ids: ["unknown-invoice"],
      });
      const unknownInvoice = await createDocument();
      expect(unknownInvoice.status).toBe(400);
      expect((await unknownInvoice.json()).error.code).toBe("CREDIT_NOTE_INVOICE_NOT_FOUND");
      expect(
        await dataSource.manager.count(CreditNoteDocument, {
          where: { credit_note_id: creditNote.id },
        }),
      ).toBe(0);
    });

    test("issues credit note documents with immutable invoice references", async () => {
      await dataSource.manager.update(CreditNote, creditNote.id, {
        referenced_invoice_document_ids: [invoice.id],
      });
      const response = await createDocument();
      expect(response.status).toBe(200);
      document = await response.json();
      expect(document.invoice_references).toEqual([
        { invoice_document_id: invoice.id, invoice_date: "2020-08-15" },
      ]);

      await dataSource.manager.update(InvoiceDocument, invoice.id, {
        invoice_date: "2021-01-01",
      });
      await dataSource.manager.update(CreditNote, creditNote.id, {
        referenced_invoice_document_ids: [],
      });
      const saved = await dataSource.manager.findOneByOrFail(CreditNoteDocument, {
        id: document.id,
      });
      expect(saved.invoice_references).toEqual([
        { invoice_document_id: invoice.id, invoice_date: "2020-08-15" },
      ]);
      expect(
        await dataSource.manager.count(CreditNoteDocumentItem, {
          where: { credit_note_document_id: document.id },
        }),
      ).toBe(1);
    });

    test("downloads credit notes with embedded XML", async () => {
      const downloadRequest = getRequest(server, "api/documents/pdf-download", {
        method: "POST",
        body: {},
      });
      const download = await fetch(
        new Request(downloadRequest, { body: JSON.stringify([payload()]) }),
      );
      expect(download.status).toBe(200);
      expect(download.headers.get("content-disposition")).toContain("_ZUGFeRD.pdf");
      expect(Buffer.from(await download.arrayBuffer()).toString("latin1")).toContain(
        "factur-x.xml",
      );
    });

    test("emails credit notes with embedded XML", async () => {
      const form = new FormData();
      form.set(
        "payload",
        JSON.stringify({
          ...payload(),
          recipient: "buyer@example.com",
          subject: "Credit note",
          message: "Credit note",
          attachmentName: "credit.pdf",
        }),
      );
      const email = await fetch(
        new Request(getRequest(server, "api/documents/send-email", { method: "POST" }), {
          body: form,
        }),
      );
      expect(email.status).toBe(201);
      const attachments = vi.mocked(sendMail).mock.calls.at(-1)![3]!;
      expect(Buffer.from(attachments[0].content!, "base64").toString("latin1")).toContain(
        "factur-x.xml",
      );
    });

    test("backs up credit notes with embedded XML", async () => {
      let creditPdf: Buffer | undefined;
      vi.mocked(uploadFile).mockImplementation(async (remotePath, localPath) => {
        if (remotePath.endsWith(`/${document.id}`)) creditPdf = await readFile(localPath);
      });
      await backupRecentDocuments();
      expect(creditPdf?.toString("latin1")).toContain("factur-x.xml");
    });

    test("does not back up credit notes without invoice references", async () => {
      const { invoice_references } = await dataSource.manager.findOneByOrFail(CreditNoteDocument, {
        id: document.id,
      });
      await dataSource.manager.update(CreditNoteDocument, document.id, {
        invoice_references: [],
      });
      vi.mocked(uploadFile).mockClear();
      try {
        await expect(backupRecentDocuments()).rejects.toThrow("Invoice references");
        expect(
          vi.mocked(uploadFile).mock.calls.some(([remotePath]) => remotePath.includes("/meta/")),
        ).toBe(false);
      } finally {
        await dataSource.manager.update(CreditNoteDocument, document.id, { invoice_references });
      }
    });
  });

  test("does not advance the backup checkpoint for an invalid invoice", async () => {
    await dataSource.manager.update(
      InvoiceDocumentItem,
      { invoice_document_id: "document_id" },
      { unit: "" },
    );
    vi.mocked(uploadFile).mockClear();

    const request = getRequest(server, "api/documents/pdf-download", { method: "POST" });
    request.headers.set("Content-Type", "application/json");
    const download = await fetch(
      new Request(request, {
        body: JSON.stringify([{ kind: DocumentKind.invoice, id: "document_id" }]),
      }),
    );
    expect(download.status).toBe(400);
    expect(download.headers.get("content-type")).toContain("application/json");
    expect(await download.json()).toMatchObject({
      error: {
        code: "INVALID_INVOICE",
        detail: "Unit of item 1 is required.",
      },
    });

    await expect(backupDocuments(dataSource)).rejects.toThrow("Unit of item 1 is required.");
    expect(
      vi.mocked(uploadFile).mock.calls.some(([remotePath]) => remotePath.includes("/meta/")),
    ).toBe(false);
  });
});
