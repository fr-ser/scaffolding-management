import { mkdtempSync } from "node:fs";
import { readFile, rm } from "node:fs/promises";
import { Server } from "node:http";
import os from "node:os";
import path from "node:path";

import { Express } from "express";
import { DataSource } from "typeorm";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";

import { closeDatabase, initializeAppDataSource } from "@/db";
import { InvoiceDocumentItem } from "@/db/entities/document_items";
import { DocumentKind } from "@/global/types/appTypes";
import { getApp } from "@/main";
import { uploadFile } from "@/services/dropbox";
import { sendMail } from "@/services/email";
import { backupDocuments } from "@/tasks/backup/document_backup";
import { getRequest } from "@/tests/api-utils";
import { getInvoiceDocument, getOfferDocument } from "@/tests/factories";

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
