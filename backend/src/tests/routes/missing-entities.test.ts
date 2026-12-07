import { mkdtempSync } from "node:fs";
import { rm } from "node:fs/promises";
import { Server } from "node:http";
import os from "node:os";
import path from "node:path";

import { DataSource } from "typeorm";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { closeDatabase, initializeAppDataSource } from "@/db";
import { CreditNote } from "@/db/entities/credit_note";
import { Invoice } from "@/db/entities/invoice";
import { Offer } from "@/db/entities/offer";
import { OfferStatus, PaymentStatus } from "@/global/types/appTypes";
import { ErrorCode } from "@/global/types/backendTypes";
import { getApp } from "@/main";
import { getRequest } from "@/tests/api-utils";
import { getOrder } from "@/tests/factories";

describe("Requests for records that do not exist", () => {
  let server: Server;
  let appDataSource: DataSource;
  let orderId: string;
  const temporaryDirectory = mkdtempSync(path.join(os.tmpdir(), "test-"));

  beforeAll(async () => {
    appDataSource = await initializeAppDataSource(path.join(temporaryDirectory, "test.db"));
    await appDataSource.runMigrations({ transaction: "all" });
    orderId = (await getOrder({}, appDataSource)).id;
    server = await new Promise((resolve) => {
      const instance = getApp().listen(0, () => resolve(instance));
    });
  });

  afterAll(async () => {
    server.close();
    await closeDatabase();
    await rm(temporaryDirectory, { recursive: true });
  });

  async function expectNotFound(response: Response) {
    expect(response.status).toBe(400);
    expect((await response.json()).error.code).toBe(ErrorCode.ENTITY_NOT_FOUND);
  }

  test.each([
    {
      path: "invoices",
      entity: Invoice,
      body: () => ({
        order_id: orderId,
        status: PaymentStatus.initial,
        invoice_date: "2024-01-01",
        payment_target: "2024-01-15",
        service_dates: ["2024-01-01"],
      }),
    },
    {
      path: "offers",
      entity: Offer,
      body: () => ({
        order_id: orderId,
        status: OfferStatus.initial,
        offer_date: "2024-01-01",
        offer_valid_until: "2024-01-15",
      }),
    },
    {
      path: "credit_notes",
      entity: CreditNote,
      body: () => ({ order_id: orderId, status: PaymentStatus.initial, credit_date: "2024-01-01" }),
    },
  ])("updating a missing $path record does not create it", async ({ path, entity, body }) => {
    const response = await fetch(
      getRequest(server, `api/orders/${path}/987654`, { method: "PATCH", body: body() }),
    );

    await expectNotFound(response);
    expect(await appDataSource.manager.existsBy(entity, { id: 987654 })).toBe(false);
  });

  test.each([
    "api/clients/K987654",
    "api/articles/Art987654",
    "api/orders/invoices/987654",
    "api/orders/offers/987654",
    "api/orders/credit_notes/987654",
    "api/orders/overdue_notices/987654",
    "api/documents/offers/A2024-01-99",
    "api/documents/overdue_notices/M2024-01-99",
  ])("deleting %s reports that it does not exist", async (url) => {
    await expectNotFound(await fetch(getRequest(server, url, { method: "DELETE" })));
  });
});
