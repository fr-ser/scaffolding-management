import { mkdtempSync } from "node:fs";
import { readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { DataSource } from "typeorm";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";

import { closeDatabase, initializeAppDataSource } from "@/db";
import { InvoiceDocumentItem } from "@/db/entities/document_items";
import { ArticleKind } from "@/global/types/appTypes";
import { uploadFile } from "@/services/dropbox";
import { backupDocuments } from "@/tasks/backup/document_backup";
import { getInvoiceDocument } from "@/tests/factories";

vi.mock("@/services/dropbox", () => ({
  getFilesInFolder: vi.fn().mockResolvedValue([]),
  renameFile: vi.fn(),
  uploadFile: vi.fn(),
}));

describe("document backup", () => {
  let dataSource: DataSource;
  const directory = mkdtempSync(path.join(os.tmpdir(), "document-backup-test-"));

  async function createInvoiceDocument(id: string, unit: string) {
    const invoice = await getInvoiceDocument(
      { id, client_postal_code: "12345", service_dates: ["2024-01-01"], items: [] },
      dataSource,
    );
    await dataSource.manager.insert(InvoiceDocumentItem, {
      invoice_document_id: invoice.id,
      kind: ArticleKind.item,
      title: "Work",
      description: "Work description",
      unit,
      price: 10,
      amount: 2,
    });
    return invoice;
  }

  const uploadedMetaFile = () =>
    vi.mocked(uploadFile).mock.calls.some(([remotePath]) => remotePath.includes("/meta/"));

  beforeAll(async () => {
    dataSource = await initializeAppDataSource(path.join(directory, "test.db"));
    await dataSource.runMigrations({ transaction: "all" });
  });

  beforeEach(() => {
    vi.mocked(uploadFile).mockReset();
  });

  afterAll(async () => {
    await closeDatabase();
    await rm(directory, { recursive: true });
  });

  test("backs up invoices as e-invoices and stores the checkpoint", async () => {
    const invoice = await createInvoiceDocument("valid-invoice", "m²");
    let invoicePdf: Buffer | undefined;
    vi.mocked(uploadFile).mockImplementation(async (remotePath, localPath) => {
      if (remotePath.endsWith(`/${invoice.id}.pdf`)) invoicePdf = await readFile(localPath);
    });

    await backupDocuments(dataSource);

    expect(invoicePdf?.toString("latin1")).toContain("factur-x.xml");
    expect(uploadedMetaFile()).toBe(true);
  });

  test("does not advance the checkpoint for an invalid invoice", async () => {
    await createInvoiceDocument("invalid-invoice", "");

    await expect(backupDocuments(dataSource)).rejects.toThrow("Unit of item 1 is required.");
    expect(uploadedMetaFile()).toBe(false);
  });
});
