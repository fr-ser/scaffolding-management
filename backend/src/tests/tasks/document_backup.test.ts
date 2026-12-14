import { readFile } from "node:fs/promises";

import { beforeEach, describe, expect, test, vi } from "vitest";

import { uploadFile } from "@/services/dropbox";
import { backupDocuments } from "@/tasks/backup/document_backup";
import { useTestDatabase } from "@/tests/db";
import { saveEInvoiceDocument } from "@/tests/factories";

vi.mock("@/services/dropbox", () => ({
  getFilesInFolder: vi.fn().mockResolvedValue([]),
  renameFile: vi.fn(),
  uploadFile: vi.fn(),
}));

describe("document backup", () => {
  const database = useTestDatabase();

  const uploadedMetaFile = () =>
    vi.mocked(uploadFile).mock.calls.some(([remotePath]) => remotePath.includes("/meta/"));

  beforeEach(() => {
    vi.mocked(uploadFile).mockReset();
  });

  test("backs up invoices as e-invoices and stores the checkpoint", async () => {
    const invoice = await saveEInvoiceDocument(database.dataSource, { id: "valid-invoice" });
    let invoicePdf: Buffer | undefined;
    vi.mocked(uploadFile).mockImplementation(async (remotePath, localPath) => {
      if (remotePath.endsWith(`/${invoice.id}.pdf`)) invoicePdf = await readFile(localPath);
    });

    await backupDocuments(database.dataSource);

    expect(invoicePdf?.toString("latin1")).toContain("factur-x.xml");
    expect(uploadedMetaFile()).toBe(true);
  });

  test("does not advance the checkpoint for an invalid invoice", async () => {
    await saveEInvoiceDocument(database.dataSource, { id: "invalid-invoice" }, "");

    await expect(backupDocuments(database.dataSource)).rejects.toThrow(
      "Unit of item 1 is required.",
    );
    expect(uploadedMetaFile()).toBe(false);
  });
});
