import { afterEach, describe, expect, test } from "vitest";

import { Invoice } from "@/db/entities/invoice";
import { Offer } from "@/db/entities/offer";
import { OfferStatus, PaymentStatus } from "@/global/types/appTypes";
import { useTestApp } from "@/tests/api-utils";
import { clearDatabase } from "@/tests/db";
import { getClient, getOffer, getOrder } from "@/tests/factories";

describe("statuses set by issuing", () => {
  const app = useTestApp();

  afterEach(() => clearDatabase(app.dataSource));

  const issue = async (path: string, id: number) => {
    const response = await app.send(`api/orders/${path}/${id}/documents`, { method: "POST" });
    expect(response.status).toBe(200);
  };

  test.each([
    [OfferStatus.initial, OfferStatus.created],
    [OfferStatus.confirmed, OfferStatus.confirmed],
  ])("issuing an offer with the status %s sets it to %s", async (status, expected) => {
    const offer = await getOffer({ status }, app.dataSource);

    await issue("offers", offer.id);

    const { status: newStatus } = await app.dataSource.manager.findOneByOrFail(Offer, {
      id: offer.id,
    });
    expect(newStatus).toBe(expected);
  });

  test.each([
    [PaymentStatus.initial, PaymentStatus.open],
    [PaymentStatus.paid, PaymentStatus.paid],
  ])("issuing an invoice with the status %s sets it to %s", async (status, expected) => {
    const client = getClient({ postal_code: "12345" });
    const order = await getOrder({ client }, app.dataSource);
    const { body: invoice } = await app.send("api/orders/invoices", {
      method: "POST",
      body: {
        order_id: order.id,
        status,
        invoice_date: "2026-01-01",
        payment_target: "2026-01-08",
        service_dates: ["2026-01-01"],
        items: [
          { kind: "Artikel", title: "Work", description: "Text", unit: "m²", price: 1, amount: 1 },
        ],
      },
    });

    await issue("invoices", invoice.id);

    const { status: newStatus } = await app.dataSource.manager.findOneByOrFail(Invoice, {
      id: invoice.id,
    });
    expect(newStatus).toBe(expected);
  });
});
