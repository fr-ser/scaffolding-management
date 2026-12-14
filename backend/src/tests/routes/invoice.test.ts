import { describe, expect, test } from "vitest";

import { Client } from "@/db/entities/client";
import { InvoiceDocument } from "@/db/entities/documents";
import { Invoice } from "@/db/entities/invoice";
import { InvoiceItem } from "@/db/entities/order_items";
import { ArticleKind } from "@/global/types/appTypes";
import { ErrorCode } from "@/global/types/backendTypes";
import { apiError, useTestApp } from "@/tests/api-utils";
import { getInvoice, getInvoiceDocument } from "@/tests/factories";

describe("invoice routes", () => {
  const app = useTestApp();

  async function addInvoiceItem(invoiceId: number) {
    await app.dataSource.manager.insert(InvoiceItem, {
      invoice_id: invoiceId,
      kind: ArticleKind.item,
      title: "Work",
      description: "Service",
      unit: "m²",
      price: 10,
      amount: 1,
    });
  }

  const createDocument = (invoiceId: number) =>
    app.send(`api/orders/invoices/${invoiceId}/documents`, { method: "POST" });

  const countDocuments = (invoiceId: number) =>
    app.dataSource.manager.count(InvoiceDocument, { where: { invoice_id: invoiceId } });

  test.each([
    ["invoice_date", "2024-13-01"],
    ["invoice_date", "2024-02-30T12:30:00.000Z"],
    ["payment_target", null],
    ["service_dates", []],
    ["service_dates", ["2024-02-30"]],
    ["service_dates", ["2024-02-29T12:30:00Z"]],
    ["service_dates", ["2020-12-31T12:30:00.000Z"]],
    ["service_dates", "2024-01-01"],
  ])("rejects invalid %s when creating or updating an invoice", async (field, value) => {
    const invoice = await getInvoice({}, app.dataSource);
    const payload = {
      order_id: invoice.order_id,
      status: invoice.status,
      invoice_date: "2024-02-11",
      payment_target: "2024-02-25",
      service_dates: ["2024-02-12"],
      items: [],
      [field]: value,
    };
    const count = await app.dataSource.manager.count(Invoice);
    const create = await app.send("api/orders/invoices", { method: "POST", body: payload });
    expect(create).toMatchObject(apiError(ErrorCode.INVALID_DATE));
    expect(await app.dataSource.manager.count(Invoice)).toBe(count);

    const update = await app.send(`api/orders/invoices/${invoice.id}`, {
      method: "PATCH",
      body: { [field]: value },
    });
    expect(update).toMatchObject(apiError(ErrorCode.INVALID_DATE));
    expect(await app.dataSource.manager.findOneByOrFail(Invoice, { id: invoice.id })).toMatchObject(
      {
        invoice_date: invoice.invoice_date,
        payment_target: invoice.payment_target,
        service_dates: invoice.service_dates,
      },
    );
  });

  test("accepts valid dates on create and partial update", async () => {
    const invoice = await getInvoice({}, app.dataSource);
    const create = await app.send("api/orders/invoices", {
      method: "POST",
      body: {
        order_id: invoice.order_id,
        status: invoice.status,
        invoice_date: "2024-02-29",
        payment_target: "2024-03-01",
        service_dates: ["2024-02-29"],
        items: [],
      },
    });
    expect(create).toMatchObject({ status: 200, body: { service_dates: ["2024-02-29"] } });

    const update = await app.send(`api/orders/invoices/${invoice.id}`, {
      method: "PATCH",
      body: { payment_target: "2024-03-02" },
    });
    expect(update).toMatchObject({ status: 200, body: { payment_target: "2024-03-02" } });
  });

  test.each(["R-2023-12-01", "R2023-12-01", "2023-12-01"])(
    "use correct new document ID: %s",
    async (id) => {
      await app.dataSource.manager.clear(InvoiceDocument);
      await getInvoiceDocument({ id }, app.dataSource);
      const invoice = await getInvoice({ invoice_date: "2023-12-12" }, app.dataSource);
      await addInvoiceItem(invoice.id);

      const response = await createDocument(invoice.id);

      expect(response).toMatchObject({ status: 200, body: { id: "2023-12-02" } });
    },
  );

  test("should use the first unused document number for the month", async () => {
    await app.dataSource.manager.clear(InvoiceDocument);
    await getInvoiceDocument({ id: "2025-11-01" }, app.dataSource);
    await getInvoiceDocument({ id: "2025-11-03" }, app.dataSource);
    const invoice = await getInvoice({ invoice_date: "2025-11-06" }, app.dataSource);
    await addInvoiceItem(invoice.id);

    const response = await createDocument(invoice.id);

    expect(response).toMatchObject({ status: 200, body: { id: "2025-11-02" } });
  });

  test("returns conflict when creating a second document for the same invoice", async () => {
    const { invoice_id } = await getInvoiceDocument({}, app.dataSource);
    await addInvoiceItem(invoice_id);

    const response = await createDocument(invoice_id);

    expect(response).toMatchObject(apiError(ErrorCode.DUPLICATE_DOCUMENT, 409));
    expect(await countDocuments(invoice_id)).toBe(1);
  });

  test("validates an incomplete invoice before checking for duplicate documents", async () => {
    const { invoice_id } = await getInvoiceDocument({ id: "incomplete_document" }, app.dataSource);

    const response = await createDocument(invoice_id);

    expect(response).toMatchObject(apiError(ErrorCode.INVALID_INVOICE));
  });

  test("rejects incomplete invoices without creating a snapshot", async () => {
    const invoice = await getInvoice({}, app.dataSource);

    const response = await createDocument(invoice.id);

    expect(response).toMatchObject({
      status: 400,
      body: {
        error: {
          code: ErrorCode.INVALID_INVOICE,
          detail: "At least one invoice item is required.",
        },
      },
    });
    expect(await countDocuments(invoice.id)).toBe(0);
  });

  test("rejects invalid e-invoice data before creating a snapshot", async () => {
    const invoice = await getInvoice({}, app.dataSource);
    await app.dataSource.manager.update(Client, invoice.order.client_id, { country: "ZZ" });
    await addInvoiceItem(invoice.id);

    expect(await createDocument(invoice.id)).toMatchObject(apiError(ErrorCode.INVALID_INVOICE));
    expect(await countDocuments(invoice.id)).toBe(0);

    await app.dataSource.manager.update(Client, invoice.order.client_id, { country: "AT" });
    expect((await createDocument(invoice.id)).status).toBe(200);
    expect(await countDocuments(invoice.id)).toBe(1);
  });

  test("preserves client names and item text in the invoice snapshot", async () => {
    const invoice = await getInvoice({}, app.dataSource);
    await app.dataSource.manager.update(Client, invoice.order.client_id, {
      company_name: " Company ",
      first_name: " First ",
      last_name: " Last ",
    });
    await addInvoiceItem(invoice.id);
    await app.dataSource.manager.update(
      InvoiceItem,
      { invoice_id: invoice.id },
      { title: " Work ", description: " Service " },
    );

    expect((await createDocument(invoice.id)).status).toBe(200);

    const document = await app.dataSource.manager.findOneOrFail(InvoiceDocument, {
      where: { invoice_id: invoice.id },
      relations: { items: true },
    });
    expect(document).toMatchObject({
      client_company_name: " Company ",
      client_first_name: " First ",
      client_last_name: " Last ",
      items: [{ title: " Work ", description: " Service " }],
    });
  });

  test("cannot delete invoice with documents", async () => {
    const invoice = await getInvoice({}, app.dataSource);
    await getInvoiceDocument(
      { invoice_id: invoice.id, order_id: invoice.order_id },
      app.dataSource,
    );

    const response = await app.send(`api/orders/invoices/${invoice.id}`, { method: "DELETE" });

    expect(response).toMatchObject(apiError(ErrorCode.FK_CONSTRAINT_DOCUMENT));
  });
});
