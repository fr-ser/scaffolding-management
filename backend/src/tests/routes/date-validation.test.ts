import { beforeAll, describe, expect, test } from "vitest";

import { Client } from "@/db/entities/client";
import {
  OfferStatus,
  OverdueNoticeLevel,
  OverdueNoticePaymentStatus,
  PaymentStatus,
} from "@/global/types/appTypes";
import { ErrorCode } from "@/global/types/backendTypes";
import { apiError, useTestApp } from "@/tests/api-utils";
import { getClient, getInvoiceDocument, getOrder } from "@/tests/factories";

const invalidDate = apiError(ErrorCode.INVALID_DATE);

describe("date validation on create and update", () => {
  const app = useTestApp();
  let orderId: string;

  beforeAll(async () => {
    orderId = (await getOrder({}, app.dataSource)).id;
    await getInvoiceDocument({ id: "invoice-1", order_id: orderId }, app.dataSource);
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
      const countRows = async () =>
        (await app.dataSource.query(`SELECT COUNT(*) AS count FROM ${entry.table}`))[0].count;
      const created = await app.send(url, { method: "POST", body: payload });
      expect(created.status).toBe(200);
      const saved = created.body;

      for (const field of entry.dates) {
        const count = await countRows();
        for (const value of [
          "2024-02-30",
          "2024-02-28T12:30:00.000Z",
          "2024-02-28T00:00:00Z",
          null,
        ]) {
          const body = { ...payload, [field]: value };
          expect(await app.send(url, { method: "POST", body })).toMatchObject(invalidDate);
          expect(
            await app.send(`${url}/${saved.id}`, { method: "PATCH", body: { [field]: value } }),
          ).toMatchObject(invalidDate);
        }
        const { [field]: omitted, ...withoutField } = payload;
        expect(omitted).toBeDefined();
        expect(await app.send(url, { method: "POST", body: withoutField })).toMatchObject(
          invalidDate,
        );
        expect(await countRows()).toBe(count);
        expect((await app.send(`${url}/${saved.id}`)).body[field]).toBe(saved[field]);
      }

      const update = await app.send(`${url}/${saved.id}`, {
        method: "PATCH",
        body: { [entry.dates[0]]: "2024-02-28" },
      });
      expect(update.status).toBe(200);
    },
  );

  test("validates optional client birthdays and allows clearing them", async () => {
    const client = await app.dataSource.manager.save(Client, getClient());
    const updateClient = (body: Record<string, unknown>) =>
      app.send(`api/clients/${client.id}`, { method: "PATCH", body });

    for (const birthday of ["2023-02-29", "2024-02-29T12:30:00.000Z", 123]) {
      expect(await app.send("api/clients", { method: "POST", body: { birthday } })).toMatchObject(
        invalidDate,
      );
      expect(await updateClient({ birthday, first_name: "Changed" })).toMatchObject(invalidDate);
    }
    expect(await app.dataSource.manager.findOneByOrFail(Client, { id: client.id })).toMatchObject({
      birthday: client.birthday,
      first_name: client.first_name,
    });

    for (const birthday of ["2024-02-29", null]) {
      expect(await updateClient({ birthday })).toMatchObject({ status: 200, body: { birthday } });
    }
    for (const body of [{}, { birthday: null }, { birthday: "2024-02-29" }]) {
      expect((await app.send("api/clients", { method: "POST", body })).status).toBe(200);
    }
  });
});
