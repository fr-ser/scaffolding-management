import { mkdtempSync } from "node:fs";
import { rm } from "node:fs/promises";
import { Server } from "node:http";
import os from "node:os";
import path from "node:path";

import { Express } from "express";
import { DataSource } from "typeorm";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { closeDatabase, initializeAppDataSource } from "@/db";
import { Client } from "@/db/entities/client";
import { InvoiceDocument } from "@/db/entities/documents";
import { Invoice } from "@/db/entities/invoice";
import { InvoiceItem } from "@/db/entities/order_items";
import { ArticleKind } from "@/global/types/appTypes";
import { ErrorCode } from "@/global/types/backendTypes";
import { getApp } from "@/main";
import { getRequest } from "@/tests/api-utils";
import { getInvoice, getInvoiceDocument } from "@/tests/factories";

describe("invoice routes", () => {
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

  async function addInvoiceItem(invoiceId: number) {
    await appDataSource.manager.insert(InvoiceItem, {
      invoice_id: invoiceId,
      kind: ArticleKind.item,
      title: "Work",
      description: "Service",
      unit: "m²",
      price: 10,
      amount: 1,
    });
  }

  test.each([
    ["invoice_date", "2024-13-01"],
    ["invoice_date", "2024-02-30T12:30:00.000Z"],
    ["payment_target", ""],
    ["payment_target", null],
    ["service_dates", []],
    ["service_dates", ["2024-02-30"]],
    ["service_dates", ["2024-02-29T12:30:00Z"]],
    ["service_dates", ["2020-12-31T12:30:00.000Z"]],
    ["service_dates", "2024-01-01"],
  ])("rejects invalid %s when creating or updating an invoice", async (field, value) => {
    const invoice = await getInvoice({}, appDataSource);
    const payload = {
      order_id: invoice.order_id,
      status: invoice.status,
      invoice_date: "2024-02-11",
      payment_target: "2024-02-25",
      service_dates: ["2024-02-12"],
      items: [],
      [field]: value,
    };
    const count = await appDataSource.manager.count(Invoice);
    const create = await fetch(
      getRequest(server, "api/orders/invoices", { method: "POST", body: payload }),
    );
    expect(create.status).toBe(400);
    expect((await create.json()).error.code).toBe(ErrorCode.INVALID_DATE);
    expect(await appDataSource.manager.count(Invoice)).toBe(count);

    const update = await fetch(
      getRequest(server, `api/orders/invoices/${invoice.id}`, {
        method: "PATCH",
        body: { [field]: value },
      }),
    );
    expect(update.status).toBe(400);
    expect((await update.json()).error.code).toBe(ErrorCode.INVALID_DATE);
    const saved = await appDataSource.manager.findOneByOrFail(Invoice, { id: invoice.id });
    expect(saved.invoice_date).toBe(invoice.invoice_date);
    expect(saved.payment_target).toBe(invoice.payment_target);
    expect(saved.service_dates).toEqual(invoice.service_dates);
  });

  test("accepts valid date strings and timestamps on create and partial update", async () => {
    const invoice = await getInvoice({}, appDataSource);
    const create = await fetch(
      getRequest(server, "api/orders/invoices", {
        method: "POST",
        body: {
          order_id: invoice.order_id,
          status: invoice.status,
          invoice_date: "2024-02-29",
          payment_target: "2024-03-01T12:30:00.000Z",
          service_dates: ["2024-02-29"],
          items: [],
        },
      }),
    );
    expect(create.status).toBe(200);
    expect((await create.json()).service_dates).toEqual(["2024-02-29"]);
    const update = await fetch(
      getRequest(server, `api/orders/invoices/${invoice.id}`, {
        method: "PATCH",
        body: { payment_target: "2024-03-01T12:30:00.000Z" },
      }),
    );
    expect(update.status).toBe(200);
    expect((await update.json()).payment_target).toBe("2024-03-01T12:30:00.000Z");
  });

  test.each(["R-2023-12-01", "R2023-12-01", "2023-12-01"])(
    "use correct new document ID: %s",
    async (id) => {
      // given
      await appDataSource.manager.clear(InvoiceDocument);
      await getInvoiceDocument({ id }, appDataSource);
      const invoice = await getInvoice({ invoice_date: "2023-12-12" }, appDataSource);
      await addInvoiceItem(invoice.id);

      // when
      const response = await fetch(
        getRequest(server, `api/orders/invoices/${invoice.id}/documents`, { method: "POST" }),
      );

      // then
      expect(response.status).toBe(200);
      const newDocument = await appDataSource.manager.findOne(InvoiceDocument, {
        where: { id: "2023-12-02" },
      });
      expect(newDocument).toBeTruthy();
    },
  );

  test("should use the first unused document number for the month", async () => {
    // given
    await appDataSource.manager.clear(InvoiceDocument);
    await getInvoiceDocument({ id: "2025-11-01" }, appDataSource);
    await getInvoiceDocument({ id: "2025-11-03" }, appDataSource);
    const invoice = await getInvoice({ invoice_date: "2025-11-06" }, appDataSource);
    await addInvoiceItem(invoice.id);

    // when
    const response = await fetch(
      getRequest(server, `api/orders/invoices/${invoice.id}/documents`, { method: "POST" }),
    );

    // then
    expect(response.status).toBe(200);
    const newDocument = await appDataSource.manager.findOne(InvoiceDocument, {
      where: { id: "2025-11-02" },
    });
    expect(newDocument).toBeTruthy();
  });

  test("returns conflict when creating a second document for the same invoice", async () => {
    const invoiceDocument = await getInvoiceDocument({}, appDataSource);
    await addInvoiceItem(invoiceDocument.invoice_id);

    const response = await fetch(
      getRequest(server, `api/orders/invoices/${invoiceDocument.invoice_id}/documents`, {
        method: "POST",
      }),
    );

    expect(response.status).toBe(409);
    expect((await response.json()).error.code).toBe(ErrorCode.DUPLICATE_DOCUMENT);
    expect(
      await appDataSource.manager.count(InvoiceDocument, {
        where: { invoice_id: invoiceDocument.invoice_id },
      }),
    ).toBe(1);
  });

  test("validates an incomplete invoice before checking for duplicate documents", async () => {
    const invoiceDocument = await getInvoiceDocument({ id: "incomplete_document" }, appDataSource);

    const response = await fetch(
      getRequest(server, `api/orders/invoices/${invoiceDocument.invoice_id}/documents`, {
        method: "POST",
      }),
    );

    expect(response.status).toBe(400);
    expect((await response.json()).error.code).toBe(ErrorCode.INVALID_INVOICE);
  });

  test("rejects incomplete invoices without creating a snapshot", async () => {
    const invoice = await getInvoice({}, appDataSource);
    const response = await fetch(
      getRequest(server, `api/orders/invoices/${invoice.id}/documents`, { method: "POST" }),
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      error: { code: ErrorCode.INVALID_INVOICE, detail: "At least one invoice item is required." },
    });

    expect(
      await appDataSource.manager.count(InvoiceDocument, { where: { invoice_id: invoice.id } }),
    ).toBe(0);
  });

  test("rejects invalid e-invoice data before creating a snapshot", async () => {
    const invoice = await getInvoice({}, appDataSource);
    await appDataSource.manager.update(Client, invoice.order.client_id, { country: "ZZ" });
    await addInvoiceItem(invoice.id);

    const createDocument = () =>
      fetch(getRequest(server, `api/orders/invoices/${invoice.id}/documents`, { method: "POST" }));

    const invalid = await createDocument();
    expect(invalid.status).toBe(400);
    expect((await invalid.json()).error.code).toBe(ErrorCode.INVALID_INVOICE);
    expect(
      await appDataSource.manager.count(InvoiceDocument, { where: { invoice_id: invoice.id } }),
    ).toBe(0);

    await appDataSource.manager.update(Client, invoice.order.client_id, { country: "AT" });
    const valid = await createDocument();
    expect(valid.status).toBe(200);
    expect(
      await appDataSource.manager.count(InvoiceDocument, { where: { invoice_id: invoice.id } }),
    ).toBe(1);
  });

  test("preserves client names and item text in the invoice snapshot", async () => {
    const invoice = await getInvoice({}, appDataSource);
    await appDataSource.manager.update(Client, invoice.order.client_id, {
      company_name: " Company ",
      first_name: " First ",
      last_name: " Last ",
    });
    await addInvoiceItem(invoice.id);
    await appDataSource.manager.update(
      InvoiceItem,
      { invoice_id: invoice.id },
      { title: " Work ", description: " Service " },
    );

    const response = await fetch(
      getRequest(server, `api/orders/invoices/${invoice.id}/documents`, { method: "POST" }),
    );

    expect(response.status).toBe(200);
    const document = await appDataSource.manager.findOneOrFail(InvoiceDocument, {
      where: { invoice_id: invoice.id },
      relations: { items: true },
    });
    expect(document).toMatchObject({
      client_company_name: " Company ",
      client_first_name: " First ",
      client_last_name: " Last ",
    });
    expect(document.items).toMatchObject([{ title: " Work ", description: " Service " }]);
  });

  test("creates a document for an invoice saved with timestamps", async () => {
    const invoice = await getInvoice(
      {
        invoice_date: "2024-02-11T12:30:00.000Z",
        payment_target: "2024-02-25T12:30:00.000Z",
      },
      appDataSource,
    );
    await addInvoiceItem(invoice.id);
    const response = await fetch(
      getRequest(server, `api/orders/invoices/${invoice.id}/documents`, { method: "POST" }),
    );
    expect(response.status).toBe(200);
  });

  test("cannot delete invoice with documents", async () => {
    const invoice = await getInvoice({}, appDataSource);
    await getInvoiceDocument({ invoice_id: invoice.id, order_id: invoice.order_id }, appDataSource);

    const response = await fetch(
      getRequest(server, `api/orders/invoices/${invoice.id}`, { method: "DELETE" }),
    );

    expect(response.status).toBe(400);
    expect((await response.json()).error.code).toBe(ErrorCode.FK_CONSTRAINT_DOCUMENT);
  });
});
