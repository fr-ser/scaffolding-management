import { mkdtempSync } from "node:fs";
import { rm } from "node:fs/promises";
import { Server } from "node:http";
import os from "node:os";
import path from "node:path";

import { DataSource } from "typeorm";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { closeDatabase, initializeAppDataSource } from "@/db";
import { Article } from "@/db/entities/article";
import { ArticleKind } from "@/global/types/appTypes";
import { ErrorCode } from "@/global/types/backendTypes";
import { getApp } from "@/main";
import { getRequest } from "@/tests/api-utils";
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

  async function send(url: string, method: string, body: Record<string, unknown>) {
    const response = await fetch(getRequest(server, url, { method, body }));
    return { status: response.status, body: await response.json() };
  }

  test.each(invalidItems)("rejects offer items with %s", async (_, invalidItem) => {
    const offer = await getOffer({}, appDataSource);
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
      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe(ErrorCode.INVALID_ITEM);
      expect(response.body.error.detail).toMatch(/^body\.items\.1(\.unit)?: /);
    }
  });

  test.each(invalidItems)("rejects invoice items with %s", async (_, invalidItem) => {
    const invoice = await getInvoice({}, appDataSource);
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
      const response = await send(url, method, payload);
      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe(ErrorCode.INVALID_ITEM);
    }
  });

  test("accepts items with standard units and headings without unit", async () => {
    const invoice = await getInvoice({}, appDataSource);
    const response = await send(`api/orders/invoices/${invoice.id}`, "PATCH", {
      items: [heading, { ...item, unit: "m²/Wo" }],
    });
    expect(response.status).toBe(200);
  });

  test.each(invalidItems)("rejects articles with %s", async (_, invalidArticle) => {
    const create = await send("api/articles", "POST", invalidArticle);
    expect(create.status).toBe(400);
    expect(create.body.error.code).toBe(ErrorCode.INVALID_ITEM);
  });

  test("validates article updates together with the stored article", async () => {
    await appDataSource.manager.insert(Article, { id: "Art900", ...article, unit: "Stk" });

    const valid = await send("api/articles/Art900", "PATCH", { unit: "pauschal" });
    expect(valid.status).toBe(200);
    expect(valid.body.unit).toBe("pauschal");

    const unknownUnit = await send("api/articles/Art900", "PATCH", { unit: "Stck" });
    expect(unknownUnit.status).toBe(400);
    const headingWithPrice = await send("api/articles/Art900", "PATCH", {
      kind: ArticleKind.heading,
      unit: null,
    });
    expect(headingWithPrice.status).toBe(400);
    expect(headingWithPrice.body.error.code).toBe(ErrorCode.INVALID_ITEM);
  });
});
