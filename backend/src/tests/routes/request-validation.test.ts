import { describe, expect, test } from "vitest";

import { Offer } from "@/db/entities/offer";
import { Order } from "@/db/entities/order";
import { OfferItem } from "@/db/entities/order_items";
import { ArticleKind, DocumentKind, OrderStatus } from "@/global/types/appTypes";
import { ErrorCode } from "@/global/types/backendTypes";
import { TestResponse, apiError, getRequest, useTestApp } from "@/tests/api-utils";
import { getOffer, getOrder } from "@/tests/factories";

const item = { kind: ArticleKind.item, title: "Work", description: "Service", unit: "Stk" };

describe("request validation of orders and documents", () => {
  const app = useTestApp();
  const send = app.send;

  function expectRejected(response: TestResponse, code = ErrorCode.INVALID_PAYLOAD) {
    expect(response).toMatchObject(apiError(code));
  }

  test("rejects order payloads that do not match the schema", async () => {
    const order = await getOrder({}, app.dataSource);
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
    const order = await getOrder({}, app.dataSource);
    const stored = await app.dataSource.manager.findOneByOrFail(Order, { id: order.id });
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
    await getOrder({}, app.dataSource);
    const notDetailed = await send("api/orders", { params: { detailed: "false" } });
    expect(notDetailed.status).toBe(200);
    expect(notDetailed.body.data[0]).not.toHaveProperty("client");

    const detailed = await send("api/orders", { params: { detailed: "true" } });
    expect(detailed.body.data[0]).toHaveProperty("client");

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
    const offer = await getOffer({}, app.dataSource);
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
    const items = await app.dataSource.manager.findBy(OfferItem, { offer_id: offer.id });
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ ...item, price: 5, amount: 2 });
    expect(items[0].id).not.toBe(99);
  });

  test("rejects unknown sub-order fields without changing the sub-order", async () => {
    const offer = await getOffer({}, app.dataSource);
    for (const body of [{ order: {} }, { documents: [] }, { status: "Unknown" }]) {
      expectRejected(await send(`api/orders/offers/${offer.id}`, { method: "PATCH", body }));
    }
    expect(await app.dataSource.manager.findOneByOrFail(Offer, { id: offer.id })).toMatchObject({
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
      const form = new FormData();
      form.append("payload", payload);
      const request = getRequest(app.server, "api/documents/send-email", { method: "POST" });
      const response = await fetch(new Request(request, { body: form }));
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
