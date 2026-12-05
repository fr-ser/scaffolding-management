import { mkdtempSync } from "node:fs";
import { rm } from "node:fs/promises";
import { Server } from "node:http";
import os from "node:os";
import path from "node:path";

import { DataSource } from "typeorm";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { closeDatabase, initializeAppDataSource } from "@/db";
import { Offer } from "@/db/entities/offer";
import { Order } from "@/db/entities/order";
import { OfferItem } from "@/db/entities/order_items";
import { ArticleKind, DocumentKind, OrderStatus } from "@/global/types/appTypes";
import { ErrorCode } from "@/global/types/backendTypes";
import { getApp } from "@/main";
import { getRequest } from "@/tests/api-utils";
import { getOffer, getOrder } from "@/tests/factories";

const item = { kind: ArticleKind.item, title: "Work", description: "Service", unit: "Stk" };

describe("request validation of orders and documents", () => {
  let server: Server;
  let appDataSource: DataSource;
  const temporaryDirectory = mkdtempSync(path.join(os.tmpdir(), "test-"));

  beforeAll(async () => {
    appDataSource = await initializeAppDataSource(path.join(temporaryDirectory, "test.db"));
    await appDataSource.runMigrations({ transaction: "all" });
    server = await new Promise((resolve) => {
      const server = getApp().listen(0, () => resolve(server));
    });
  });

  afterAll(async () => {
    server.close();
    await closeDatabase();
    await rm(temporaryDirectory, { recursive: true });
  });

  async function send(
    url: string,
    options: Parameters<typeof getRequest>[2] = {},
  ): Promise<{ status: number; body: { error?: { code: string; detail?: string } } & object }> {
    const response = await fetch(getRequest(server, url, options));
    return { status: response.status, body: await response.json() };
  }

  function expectRejected(
    response: Awaited<ReturnType<typeof send>>,
    code = ErrorCode.INVALID_PAYLOAD,
  ) {
    expect(response.status).toBe(400);
    expect(response.body.error?.code).toBe(code);
  }

  test("rejects order payloads that do not match the schema", async () => {
    const order = await getOrder({}, appDataSource);
    const valid = {
      client_id: order.client_id,
      status: OrderStatus.offer,
      title: "Title",
      can_have_cash_discount: false,
    };
    for (const body of [
      { ...valid, title: null },
      { ...valid, status: "Unknown" },
      { ...valid, discount_duration: "7" },
      { ...valid, offers: [] },
    ]) {
      expectRejected(await send("api/orders", { method: "POST", body }));
      expectRejected(await send(`api/orders/${order.id}`, { method: "PATCH", body }));
    }
    expect((await send("api/orders", { method: "POST", body: valid })).status).toBe(200);
  });

  test("ignores server-managed order fields", async () => {
    const order = await getOrder({}, appDataSource);
    const stored = await appDataSource.manager.findOneByOrFail(Order, { id: order.id });
    const response = await send(`api/orders/${order.id}`, {
      method: "PATCH",
      body: { id: "A-other", created_at: 5, updated_at: 5, title: "Changed" },
    });
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      id: order.id,
      created_at: stored.created_at,
      title: "Changed",
    });
  });

  test("parses boolean query parameters", async () => {
    await getOrder({}, appDataSource);
    const notDetailed = await send("api/orders", { params: { detailed: "false" } });
    expect(notDetailed.status).toBe(200);
    expect((notDetailed.body as { data: object[] }).data[0]).not.toHaveProperty("client");

    const detailed = await send("api/orders", { params: { detailed: "true" } });
    expect((detailed.body as { data: object[] }).data[0]).toHaveProperty("client");

    expectRejected(await send("api/orders", { params: { detailed: "yes" } }));
    expectRejected(await send("api/orders/A1/documents", { params: { withItems: "1" } }));
    expectRejected(await send("api/orders/A1/documents", { params: { kind: "Unknown" } }));
    expectRejected(await send("api/orders/reports/prepared-orders", { params: { take: "x" } }));
  });

  test("rejects sub-order IDs that are not positive integers", async () => {
    for (const route of ["offers", "invoices", "credit_notes", "overdue_notices"]) {
      for (const id of ["abc", "0", "1.5"]) {
        expectRejected(await send(`api/orders/${route}/${id}`));
        expectRejected(await send(`api/orders/${route}/${id}`, { method: "DELETE" }));
      }
    }
  });

  test("rejects invalid sub-order items and accepts stored items sent back", async () => {
    const offer = await getOffer({}, appDataSource);
    const base = {
      order_id: offer.order_id,
      status: offer.status,
      offer_date: "2024-02-01",
      offer_valid_until: "2024-03-01",
    };
    for (const items of [
      [{ ...item, amount: "1" }],
      [{ ...item, kind: "Unknown" }],
      [{ ...item, unknown: true }],
      { ...item },
    ]) {
      expectRejected(await send("api/orders/offers", { method: "POST", body: { ...base, items } }));
      expectRejected(
        await send(`api/orders/offers/${offer.id}`, { method: "PATCH", body: { items } }),
      );
    }

    const storedItem = { ...item, id: 99, offer_id: offer.id, price: 5, amount: 2 };
    const response = await send(`api/orders/offers/${offer.id}`, {
      method: "PATCH",
      body: { items: [storedItem] },
    });
    expect(response.status).toBe(200);
    const items = await appDataSource.manager.findBy(OfferItem, { offer_id: offer.id });
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ ...item, price: 5, amount: 2 });
    expect(items[0].id).not.toBe(99);
  });

  test("rejects unknown sub-order fields without changing the sub-order", async () => {
    const offer = await getOffer({}, appDataSource);
    for (const body of [{ order: {} }, { documents: [] }, { status: "Unknown" }]) {
      expectRejected(await send(`api/orders/offers/${offer.id}`, { method: "PATCH", body }));
    }
    expect(await appDataSource.manager.findOneByOrFail(Offer, { id: offer.id })).toMatchObject({
      status: offer.status,
    });
  });

  test("validates document list queries and PDF download payloads", async () => {
    expectRejected(await send("api/documents", { params: { take: "abc" } }));
    for (const body of [
      { kind: DocumentKind.invoice, id: "R1" },
      [{ kind: "Unknown", id: "R1" }],
      [{ kind: DocumentKind.invoice }],
    ]) {
      expectRejected(await send("api/documents/pdf-download", { method: "POST", body }));
    }
    expectRejected(
      await send("api/documents/pdf-download", { method: "POST", body: [] }),
      ErrorCode.PDF_NO_DOCUMENTS_SELECTED,
    );
  });

  test("validates the payload of the send-email form", async () => {
    for (const payload of ["not json", JSON.stringify({ kind: DocumentKind.invoice })]) {
      const formData = new FormData();
      formData.append("payload", payload);
      const request = getRequest(server, "api/documents/send-email", { method: "POST" });
      const response = await fetch(request.url, {
        method: "POST",
        headers: { Authorization: request.headers.get("Authorization") ?? "" },
        body: formData,
      });
      expect(response.status).toBe(400);
      expect((await response.json()).error.code).toBe(ErrorCode.INVALID_PAYLOAD);
    }
  });

  test("rejects attachment paths that could leave the order folder", async () => {
    expectRejected(
      await send("api/orders/A1/attachments/..%2Fother", { method: "DELETE" }),
      ErrorCode.INVALID_FILE_NAME,
    );
    expectRejected(await send("api/orders/..%2F..%2Fx/attachments"), ErrorCode.INVALID_FILE_NAME);
  });
});
