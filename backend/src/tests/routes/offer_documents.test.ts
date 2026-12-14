import { describe, expect, test } from "vitest";

import { OfferDocument } from "@/db/entities/documents";
import { useTestApp } from "@/tests/api-utils";
import { getClient, getOffer, getOfferDocument, getOrder } from "@/tests/factories";

describe("offer document routes", () => {
  const app = useTestApp();

  const createDocument = (offerId: number) =>
    app.send(`api/orders/offers/${offerId}/documents`, { method: "POST" });

  test("creates a new offer document with correct ID when one already exists", async () => {
    await app.dataSource.manager.clear(OfferDocument);
    await getOfferDocument({ id: "A2025-11-01" }, app.dataSource);
    const offer = await getOffer({ offer_date: "2025-11-12" }, app.dataSource);

    const response = await createDocument(offer.id);

    expect(response).toMatchObject({ status: 200, body: { id: "A2025-11-02" } });
  });

  test("creates offer document snapshotting client country, vat_id and reverse_vat", async () => {
    const client = getClient({ country: "CH", vat_id: "CHE-123.456.789", reverse_vat: true });
    const order = await getOrder({ client }, app.dataSource);
    const offer = await getOffer({ order }, app.dataSource);

    const response = await createDocument(offer.id);

    expect(response).toMatchObject({
      status: 200,
      body: { client_country: "CH", client_vat_id: "CHE-123.456.789", client_reverse_vat: true },
    });
    expect(response.body).not.toHaveProperty("reverse_vat");
  });
});
