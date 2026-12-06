import { mkdtempSync } from "node:fs";
import { rm } from "node:fs/promises";
import { Server } from "node:http";
import os from "node:os";
import path from "node:path";

import { Express } from "express";
import { DataSource } from "typeorm";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { closeDatabase, initializeAppDataSource } from "@/db";
import { OverdueNotice as DbOverdueNotice } from "@/db/entities/overdue_notice";
import { OverdueNoticeLevel, OverdueNoticePaymentStatus } from "@/global/types/appTypes";
import { ErrorCode } from "@/global/types/backendTypes";
import { OverdueNoticeCreate } from "@/global/types/dataEditTypes";
import { getApp } from "@/main";
import { getRequest } from "@/tests/api-utils";
import { getInvoiceDocument, getOrder, getOverdueNotice } from "@/tests/factories";

describe("overdue notice routes", () => {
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

  test("links the given invoice documents when creating an overdue notice", async () => {
    // given
    const order = await getOrder({}, appDataSource);
    const invoiceDocument = await getInvoiceDocument({ order_id: order.id }, appDataSource);
    const payload: OverdueNoticeCreate = {
      order_id: order.id,
      description: "Description",
      notice_date: "2021-01-01",
      payments_until: "2022-01-02",
      payment_target: "2022-01-03",
      payment_status: OverdueNoticePaymentStatus.initial,
      notice_level: OverdueNoticeLevel.first,
      notice_costs: 1,
      default_interest: 2,
      invoice_documents: [invoiceDocument.id],
    };

    // when
    const response = await fetch(
      getRequest(server, "api/orders/overdue_notices", { method: "POST", body: payload }),
    );

    // then
    expect(response.status).toBe(200);
    const createdId = (await response.json()).id;
    const overdueNotice = await appDataSource.manager.findOne(DbOverdueNotice, {
      where: { id: createdId },
      relations: { invoice_documents: true },
    });
    expect(overdueNotice?.invoice_documents.map((document) => document.id)).toEqual([
      invoiceDocument.id,
    ]);
  });

  let invoiceCounter = 0;
  const nextInvoiceId = () => `overdue-test-invoice-${++invoiceCounter}`;

  function getCreatePayload(orderId: string, invoiceDocuments: unknown): Record<string, unknown> {
    return {
      order_id: orderId,
      notice_date: "2021-01-01",
      payments_until: "2022-01-02",
      payment_target: "2022-01-03",
      payment_status: OverdueNoticePaymentStatus.initial,
      notice_level: OverdueNoticeLevel.first,
      notice_costs: 1,
      invoice_documents: invoiceDocuments,
    };
  }

  async function getLinkedInvoiceDocumentIds(id: number) {
    const overdueNotice = await appDataSource.manager.findOneOrFail(DbOverdueNotice, {
      where: { id },
      relations: { invoice_documents: true },
    });
    return overdueNotice.invoice_documents.map((document) => document.id);
  }

  test.each([[[]], [["invoice-a", "invoice-a"]], [[""]], [undefined]])(
    "rejects invalid invoice documents %j",
    async (value) => {
      const invoiceDocument = await getInvoiceDocument({ id: nextInvoiceId() }, appDataSource);
      const overdueNotice = await getOverdueNotice(
        { order_id: invoiceDocument.order_id, invoice_documents: [invoiceDocument] },
        appDataSource,
      );
      const count = await appDataSource.manager.count(DbOverdueNotice);

      const create = await fetch(
        getRequest(server, "api/orders/overdue_notices", {
          method: "POST",
          body: getCreatePayload(overdueNotice.order_id, value),
        }),
      );
      expect(create.status).toBe(400);
      expect((await create.json()).error.code).toBe(ErrorCode.INVALID_OVERDUE_NOTICE);
      expect(await appDataSource.manager.count(DbOverdueNotice)).toBe(count);

      if (value === undefined) return; // Omitting the field is allowed on update.
      const update = await fetch(
        getRequest(server, `api/orders/overdue_notices/${overdueNotice.id}`, {
          method: "PATCH",
          body: { invoice_documents: value },
        }),
      );
      expect(update.status).toBe(400);
      expect((await update.json()).error.code).toBe(ErrorCode.INVALID_OVERDUE_NOTICE);
      expect(await getLinkedInvoiceDocumentIds(overdueNotice.id)).toEqual([invoiceDocument.id]);
    },
  );

  test("rejects invoice documents of another order", async () => {
    const ownInvoice = await getInvoiceDocument({ id: nextInvoiceId() }, appDataSource);
    const otherInvoice = await getInvoiceDocument({ id: nextInvoiceId() }, appDataSource);
    const overdueNotice = await getOverdueNotice(
      { order_id: ownInvoice.order_id, invoice_documents: [ownInvoice] },
      appDataSource,
    );
    const count = await appDataSource.manager.count(DbOverdueNotice);

    for (const ids of [["unknown-invoice"], [otherInvoice.id], [ownInvoice.id, otherInvoice.id]]) {
      const create = await fetch(
        getRequest(server, "api/orders/overdue_notices", {
          method: "POST",
          body: getCreatePayload(overdueNotice.order_id, ids),
        }),
      );
      expect(create.status).toBe(400);
      expect((await create.json()).error.code).toBe(ErrorCode.OVERDUE_NOTICE_INVOICE_NOT_FOUND);

      const update = await fetch(
        getRequest(server, `api/orders/overdue_notices/${overdueNotice.id}`, {
          method: "PATCH",
          body: { invoice_documents: ids },
        }),
      );
      expect(update.status).toBe(400);
      expect((await update.json()).error.code).toBe(ErrorCode.OVERDUE_NOTICE_INVOICE_NOT_FOUND);
    }

    // Moving the overdue notice to another order would leave its invoice documents behind.
    const move = await fetch(
      getRequest(server, `api/orders/overdue_notices/${overdueNotice.id}`, {
        method: "PATCH",
        body: { order_id: otherInvoice.order_id },
      }),
    );
    expect(move.status).toBe(400);
    expect((await move.json()).error.code).toBe(ErrorCode.OVERDUE_NOTICE_INVOICE_NOT_FOUND);

    expect(await appDataSource.manager.count(DbOverdueNotice)).toBe(count);
    const saved = await appDataSource.manager.findOneByOrFail(DbOverdueNotice, {
      id: overdueNotice.id,
    });
    expect(saved.order_id).toBe(ownInvoice.order_id);
    expect(await getLinkedInvoiceDocumentIds(overdueNotice.id)).toEqual([ownInvoice.id]);
  });

  test("replaces the invoice documents on update", async () => {
    const firstInvoice = await getInvoiceDocument({ id: nextInvoiceId() }, appDataSource);
    const secondInvoice = await getInvoiceDocument(
      { id: nextInvoiceId(), order_id: firstInvoice.order_id },
      appDataSource,
    );
    const overdueNotice = await getOverdueNotice(
      { order_id: firstInvoice.order_id, invoice_documents: [firstInvoice] },
      appDataSource,
    );

    const response = await fetch(
      getRequest(server, `api/orders/overdue_notices/${overdueNotice.id}`, {
        method: "PATCH",
        body: { invoice_documents: [secondInvoice.id] },
      }),
    );

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.invoice_documents.map((document: { id: string }) => document.id)).toEqual([
      secondInvoice.id,
    ]);
    expect(await getLinkedInvoiceDocumentIds(overdueNotice.id)).toEqual([secondInvoice.id]);
  });

  test("keeps overdue notices without invoice documents editable", async () => {
    // Overdue notices created before invoice documents were required may have none.
    const order = await getOrder({}, appDataSource);
    const overdueNotice = await getOverdueNotice(
      { order_id: order.id, invoice_documents: [] },
      appDataSource,
    );

    const response = await fetch(
      getRequest(server, `api/orders/overdue_notices/${overdueNotice.id}`, {
        method: "PATCH",
        body: { description: "Updated", order_id: order.id },
      }),
    );

    expect(response.status).toBe(200);
    expect((await response.json()).description).toBe("Updated");
  });

  test("keeps stored invoice documents of another order editable", async () => {
    // Production has an overdue notice linked to an invoice document of another order.
    const ownInvoice = await getInvoiceDocument({ id: nextInvoiceId() }, appDataSource);
    const foreignInvoice = await getInvoiceDocument({ id: nextInvoiceId() }, appDataSource);
    const overdueNotice = await getOverdueNotice(
      { order_id: ownInvoice.order_id, invoice_documents: [foreignInvoice] },
      appDataSource,
    );

    // The frontend sends all fields, including the unchanged invoice documents.
    const keep = await fetch(
      getRequest(server, `api/orders/overdue_notices/${overdueNotice.id}`, {
        method: "PATCH",
        body: {
          order_id: overdueNotice.order_id,
          payment_status: OverdueNoticePaymentStatus.paid,
          invoice_documents: [foreignInvoice.id],
        },
      }),
    );
    expect(keep.status).toBe(200);
    expect((await keep.json()).payment_status).toBe(OverdueNoticePaymentStatus.paid);

    const add = await fetch(
      getRequest(server, `api/orders/overdue_notices/${overdueNotice.id}`, {
        method: "PATCH",
        body: { invoice_documents: [foreignInvoice.id, ownInvoice.id] },
      }),
    );
    expect(add.status).toBe(200);
    expect(await getLinkedInvoiceDocumentIds(overdueNotice.id)).toEqual(
      [foreignInvoice.id, ownInvoice.id].sort(),
    );
  });
});
