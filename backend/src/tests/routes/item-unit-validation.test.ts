import { describe, expect, test } from "vitest";

import { Article } from "@/db/entities/article";
import { ArticleKind } from "@/global/types/appTypes";
import { ErrorCode } from "@/global/types/backendTypes";
import { apiError, useTestApp } from "@/tests/api-utils";
import { getInvoice, getOffer } from "@/tests/factories";

const article = { kind: ArticleKind.item, title: "Work", description: "Service", price: 10 };
const item = { ...article, amount: 1 };
const heading = { kind: ArticleKind.heading, title: "Heading", description: "Text" };

const invalidItems = [
  ["an unknown unit", { ...article, unit: "Stck" }],
  ["a missing unit", { ...article }],
  ["a heading with a unit", { ...heading, unit: "Stk" }],
  ["a heading with a price", { ...heading, price: 10 }],
] as const;

describe("item unit validation", () => {
  const app = useTestApp();
  const invalidItemError = apiError(ErrorCode.INVALID_ITEM);

  const send = (url: string, method: string, body: Record<string, unknown>) =>
    app.send(url, { method, body });

  test.each(invalidItems)("rejects offer items with %s", async (_, invalidItem) => {
    const offer = await getOffer({}, app.dataSource);
    const payload = {
      order_id: offer.order_id,
      status: offer.status,
      offer_date: "2024-02-01",
      offer_valid_until: "2024-03-01",
      items: [
        { ...item, unit: "Stk" },
        { amount: 1, ...invalidItem },
      ],
    };

    for (const [url, method] of [
      ["api/orders/offers", "POST"],
      [`api/orders/offers/${offer.id}`, "PATCH"],
    ]) {
      const response = await send(url, method, payload);
      expect(response).toMatchObject(invalidItemError);
      expect(response.body.error.detail).toMatch(/^body\.items\.1(\.unit)?: /);
    }
  });

  test.each(invalidItems)("rejects invoice items with %s", async (_, invalidItem) => {
    const invoice = await getInvoice({}, app.dataSource);
    const payload = {
      order_id: invoice.order_id,
      status: invoice.status,
      invoice_date: "2024-02-11",
      payment_target: "2024-02-25",
      service_dates: ["2024-02-12"],
      items: [{ amount: 1, ...invalidItem }],
    };

    for (const [url, method] of [
      ["api/orders/invoices", "POST"],
      [`api/orders/invoices/${invoice.id}`, "PATCH"],
    ]) {
      expect(await send(url, method, payload)).toMatchObject(invalidItemError);
    }
  });

  test("accepts items with standard units and headings without unit", async () => {
    const invoice = await getInvoice({}, app.dataSource);
    const response = await send(`api/orders/invoices/${invoice.id}`, "PATCH", {
      items: [heading, { ...item, unit: "m²/Wo" }],
    });
    expect(response.status).toBe(200);
  });

  test.each(invalidItems)("rejects articles with %s", async (_, invalidArticle) => {
    expect(await send("api/articles", "POST", invalidArticle)).toMatchObject(invalidItemError);
  });

  test("validates article updates together with the stored article", async () => {
    await app.dataSource.manager.insert(Article, { id: "Art900", ...article, unit: "Stk" });

    const patch = (body: Record<string, unknown>) => send("api/articles/Art900", "PATCH", body);

    expect(await patch({ unit: "pauschal" })).toMatchObject({
      status: 200,
      body: { unit: "pauschal" },
    });
    expect((await patch({ unit: "Stck" })).status).toBe(400);
    expect(await patch({ kind: ArticleKind.heading, unit: null })).toMatchObject(invalidItemError);
  });
});
