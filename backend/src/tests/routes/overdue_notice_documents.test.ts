import { mkdtempSync } from "node:fs";
import { Server } from "node:http";
import os from "node:os";
import path from "node:path";

import { Express } from "express";
import { DataSource } from "typeorm";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { closeDatabase, initializeAppDataSource } from "@/db";
import { OverdueNoticeDocument } from "@/db/entities/documents";
import { ErrorCode } from "@/global/types/backendTypes";
import { getApp } from "@/main";
import { getRequest } from "@/tests/api-utils";

import { getInvoiceDocument, getOverdueNotice, getOverdueNoticeDocument } from "../factories";

describe("overdue notice document routes", () => {
  let app: Express;
  let server: Server;
  let appDataSource: DataSource;
  const temporaryDirectory = mkdtempSync(path.join(os.tmpdir(), "test-"));

  beforeAll(async () => {
    appDataSource = await initializeAppDataSource(path.join(temporaryDirectory, "test.db"));
    await appDataSource.runMigrations({ transaction: "all" });
    app = getApp();
    server = await new Promise((resolve) => {
      const s = app.listen(0, () => resolve(s));
    });
  });

  afterAll(async () => {
    server.close();
    await closeDatabase();
  });

  test("creates a new overdue notice document with correct ID when one already exists", async () => {
    // given
    await appDataSource.manager.clear(OverdueNoticeDocument);
    await getOverdueNoticeDocument({ id: "M2025-11-01" }, appDataSource);
    const invoiceDocument = await getInvoiceDocument(
      { id: "overdue-document-invoice" },
      appDataSource,
    );
    const offer = await getOverdueNotice(
      {
        notice_date: "2025-11-12",
        order_id: invoiceDocument.order_id,
        invoice_documents: [invoiceDocument],
      },
      appDataSource,
    );

    // when
    const response = await fetch(
      getRequest(server, `api/orders/overdue_notices/${offer.id}/documents`, { method: "POST" }),
    );

    // then
    expect(response.status).toBe(200);
    const newDocument = await appDataSource.manager.findOne(OverdueNoticeDocument, {
      where: { id: "M2025-11-02" },
    });
    expect(newDocument).toBeTruthy();
  });

  test("returns conflict when creating a second document for the same overdue notice", async () => {
    const invoiceDocument = await getInvoiceDocument(
      { id: "duplicate-document-invoice" },
      appDataSource,
    );
    const overdueNotice = await getOverdueNotice(
      { order_id: invoiceDocument.order_id, invoice_documents: [invoiceDocument] },
      appDataSource,
    );
    const overdueNoticeDocument = await getOverdueNoticeDocument(
      { overdue_notice_id: overdueNotice.id, invoice_documents: [invoiceDocument] },
      appDataSource,
    );

    const response = await fetch(
      getRequest(
        server,
        `api/orders/overdue_notices/${overdueNoticeDocument.overdue_notice_id}/documents`,
        {
          method: "POST",
        },
      ),
    );

    expect(response.status).toBe(409);
    expect((await response.json()).error.code).toBe(ErrorCode.DUPLICATE_DOCUMENT);
  });

  test("refuses to issue a document for an overdue notice without invoice documents", async () => {
    // Overdue notices created before invoice documents were required may have none.
    const overdueNotice = await getOverdueNotice({ invoice_documents: [] }, appDataSource);

    const response = await fetch(
      getRequest(server, `api/orders/overdue_notices/${overdueNotice.id}/documents`, {
        method: "POST",
      }),
    );

    expect(response.status).toBe(400);
    expect((await response.json()).error.code).toBe(ErrorCode.INVALID_OVERDUE_NOTICE);
    expect(
      await appDataSource.manager.countBy(OverdueNoticeDocument, {
        overdue_notice_id: overdueNotice.id,
      }),
    ).toBe(0);
  });
});
