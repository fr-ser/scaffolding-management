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
import {
  OfferStatus,
  OverdueNoticeLevel,
  OverdueNoticePaymentStatus,
  PaymentStatus,
} from "@/global/types/appTypes";
import { ErrorCode } from "@/global/types/backendTypes";
import { getApp } from "@/main";
import { getRequest } from "@/tests/api-utils";
import { getClient, getInvoiceDocument, getOrder } from "@/tests/factories";

describe("date validation on create and update", () => {
  let app: Express;
  let server: Server;
  let dataSource: DataSource;
  let orderId: string;
  const temporaryDirectory = mkdtempSync(path.join(os.tmpdir(), "test-"));

  beforeAll(async () => {
    dataSource = await initializeAppDataSource(path.join(temporaryDirectory, "test.db"));
    await dataSource.runMigrations({ transaction: "all" });
    orderId = (await getOrder({}, dataSource)).id;
    await getInvoiceDocument({ id: "invoice-1", order_id: orderId }, dataSource);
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

  const cases = [
    {
      route: "offers",
      table: "offer",
      dates: ["offer_date", "offer_valid_until"],
      payload: {
        status: OfferStatus.initial,
        offer_date: "2024-02-29",
        offer_valid_until: "2024-03-01",
        items: [],
      },
    },
    {
      route: "credit_notes",
      table: "credit_note",
      dates: ["credit_date"],
      payload: {
        status: PaymentStatus.initial,
        credit_date: "2024-02-29",
        items: [],
        referenced_invoice_document_ids: ["invoice-1"],
      },
    },
    {
      route: "overdue_notices",
      table: "overdue_notice",
      dates: ["notice_date", "payments_until", "payment_target"],
      payload: {
        notice_date: "2024-02-29",
        payments_until: "2024-03-01",
        payment_target: "2024-03-02",
        payment_status: OverdueNoticePaymentStatus.initial,
        notice_level: OverdueNoticeLevel.first,
        notice_costs: 1,
        invoice_documents: ["invoice-1"],
      },
    },
  ];

  test.each(cases)(
    "$route validates all date fields on create and partial update",
    async (entry) => {
      const url = `api/orders/${entry.route}`;
      const payload: Record<string, unknown> = { ...entry.payload, order_id: orderId };
      const created = await fetch(getRequest(server, url, { method: "POST", body: payload }));
      expect(created.status).toBe(200);
      const saved = await created.json();

      for (const field of entry.dates) {
        const count = (await dataSource.query(`SELECT COUNT(*) AS count FROM ${entry.table}`))[0]
          .count;
        for (const value of [
          "2024-02-30",
          "2024-02-28T12:30:00.000Z",
          "2024-02-28T00:00:00Z",
          null,
        ]) {
          const create = await fetch(
            getRequest(server, url, { method: "POST", body: { ...payload, [field]: value } }),
          );
          expect(create.status).toBe(400);
          expect((await create.json()).error.code).toBe(ErrorCode.INVALID_DATE);

          const update = await fetch(
            getRequest(server, `${url}/${saved.id}`, {
              method: "PATCH",
              body: { [field]: value },
            }),
          );
          expect(update.status).toBe(400);
          expect((await update.json()).error.code).toBe(ErrorCode.INVALID_DATE);
        }
        const { [field]: omitted, ...withoutField } = payload;
        expect(omitted).toBeDefined();
        const missing = await fetch(
          getRequest(server, url, { method: "POST", body: withoutField }),
        );
        expect(missing.status).toBe(400);
        expect((await missing.json()).error.code).toBe(ErrorCode.INVALID_DATE);
        expect(
          (await dataSource.query(`SELECT COUNT(*) AS count FROM ${entry.table}`))[0].count,
        ).toBe(count);
        const current = await fetch(getRequest(server, `${url}/${saved.id}`));
        expect((await current.json())[field]).toBe(saved[field]);
      }

      const update = await fetch(
        getRequest(server, `${url}/${saved.id}`, {
          method: "PATCH",
          body: { [entry.dates[0]]: "2024-02-28" },
        }),
      );
      expect(update.status).toBe(200);
    },
  );

  test("validates optional client birthdays and allows clearing them", async () => {
    const client = getClient();
    await dataSource.manager.save(Client, client);
    for (const value of ["2023-02-29", "2024-02-29T12:30:00.000Z", 123]) {
      const create = await fetch(
        getRequest(server, "api/clients", { method: "POST", body: { birthday: value } }),
      );
      expect(create.status).toBe(400);
      expect((await create.json()).error.code).toBe(ErrorCode.INVALID_DATE);
      const update = await fetch(
        getRequest(server, `api/clients/${client.id}`, {
          method: "PATCH",
          body: { birthday: value, first_name: "Changed" },
        }),
      );
      expect(update.status).toBe(400);
      expect((await update.json()).error.code).toBe(ErrorCode.INVALID_DATE);
    }
    expect(await dataSource.manager.findOneByOrFail(Client, { id: client.id })).toMatchObject({
      birthday: client.birthday,
      first_name: client.first_name,
    });
    for (const birthday of ["2024-02-29", null]) {
      const update = await fetch(
        getRequest(server, `api/clients/${client.id}`, { method: "PATCH", body: { birthday } }),
      );
      expect(update.status).toBe(200);
      expect((await update.json()).birthday).toBe(birthday);
    }
    for (const body of [{}, { birthday: null }, { birthday: "2024-02-29" }]) {
      const create = await fetch(getRequest(server, "api/clients", { method: "POST", body }));
      expect(create.status).toBe(200);
    }
  });
});
