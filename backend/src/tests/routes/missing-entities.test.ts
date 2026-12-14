import { beforeAll, describe, expect, test } from "vitest";

import { CreditNote } from "@/db/entities/credit_note";
import { Invoice } from "@/db/entities/invoice";
import { Offer } from "@/db/entities/offer";
import { OfferStatus, PaymentStatus } from "@/global/types/appTypes";
import { ErrorCode } from "@/global/types/backendTypes";
import { apiError, useTestApp } from "@/tests/api-utils";
import { getOrder } from "@/tests/factories";

describe("Requests for records that do not exist", () => {
  const app = useTestApp();
  const notFound = apiError(ErrorCode.ENTITY_NOT_FOUND);
  let orderId: string;

  beforeAll(async () => {
    orderId = (await getOrder({}, app.dataSource)).id;
  });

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
    const response = await app.send(`api/orders/${path}/987654`, { method: "PATCH", body: body() });

    expect(response).toMatchObject(notFound);
    expect(await app.dataSource.manager.existsBy(entity, { id: 987654 })).toBe(false);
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
    expect(await app.send(url, { method: "DELETE" })).toMatchObject(notFound);
  });
});
