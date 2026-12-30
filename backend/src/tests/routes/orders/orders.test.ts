import { afterEach, describe, expect, test } from "vitest";

import { USER_EMPLOYEE_NAME } from "@/config";
import { ArticleKind, OfferStatus } from "@/global/types/appTypes";
import { ErrorCode } from "@/global/types/backendTypes";
import { Order } from "@/global/types/entities";
import { apiError, useTestApp } from "@/tests/api-utils";
import { clearDatabase } from "@/tests/db";
import {
  getCreditNoteDocument,
  getInvoice,
  getInvoiceDocument,
  getOffer,
  getOfferDocument,
  getOrder,
  getOverdueNotice,
  getOverdueNoticeDocument,
} from "@/tests/factories";

describe("Orders routes", () => {
  const app = useTestApp();

  afterEach(() => clearDatabase(app.dataSource));

  test("get orders by search", async () => {
    await getOrder({}, app.dataSource); // this order should not be found
    const orderFoundById = await getOrder({ id: "A100" }, app.dataSource);
    const orderFoundByTitle = await getOrder({ title: "pre A100 post" }, app.dataSource);

    const response = await app.send("api/orders", { params: { search: "A100" } });

    expect(response).toMatchObject({ status: 200, body: { totalCount: 2 } });
    expect(new Set(response.body.data.map((order: Order) => order.id))).toEqual(
      new Set([orderFoundById.id, orderFoundByTitle.id]),
    );
  });

  test("get a specific order for different roles with different joins", async () => {
    const order = await getOrder({}, app.dataSource);
    const offer = await getOffer({ order }, app.dataSource);
    const invoice = await getInvoice({ order }, app.dataSource);
    const overdueNotice = await getOverdueNotice({ order }, app.dataSource);

    expect(await app.send(`api/orders/${order.id}`)).toMatchObject({
      status: 200,
      body: {
        offers: [{ id: offer.id }],
        invoices: [{ id: invoice.id }],
        overdue_notices: [{ id: overdueNotice.id }],
      },
    });

    const employee = await app.send(`api/orders/${order.id}`, { userName: USER_EMPLOYEE_NAME });
    expect(employee.status).toBe(200);
    expect(employee.body).not.toHaveProperty("offers");
    expect(employee.body).not.toHaveProperty("invoices");
    expect(employee.body).not.toHaveProperty("overdue_notices");
  });

  test("returns the items in the order they were saved", async () => {
    const order = await getOrder({}, app.dataSource);
    const texts = { title: "Note", description: "Text", kind: ArticleKind.heading };
    const work = { ...texts, kind: ArticleKind.item, unit: "m²", price: 1, amount: 1 };
    const { body: offer } = await app.send("api/orders/offers", {
      method: "POST",
      body: {
        order_id: order.id,
        status: OfferStatus.initial,
        offer_date: "2026-12-01",
        offer_valid_until: "2026-12-15",
        items: ["1", "2", "3", "4"].map((title, index) => ({
          ...(index % 2 ? work : texts),
          title,
        })),
      },
    });
    expect(offer.id).toBeTruthy();

    const { body } = await app.send(`api/orders/${order.id}`);
    expect(body.offers[0].items.map(({ title }: { title: string }) => title)).toEqual([
      "1",
      "2",
      "3",
      "4",
    ]);
  });

  test("gets order documents sorted by document kind and document number", async () => {
    const order_id = (await getOrder({ id: "A100" }, app.dataSource)).id;
    await getOverdueNoticeDocument(
      { id: "M2025-07-01", order_id, invoice_documents: [] },
      app.dataSource,
    );
    await getInvoiceDocument({ id: "R2025-07-31", order_id }, app.dataSource);
    await getCreditNoteDocument({ id: "G2025-07-01", order_id }, app.dataSource);
    await getOfferDocument({ id: "A2025-07-02", order_id }, app.dataSource);
    await getInvoiceDocument({ id: "R2025-07-27", order_id }, app.dataSource);
    await getOfferDocument({ id: "A2025-07-01", order_id }, app.dataSource);

    const response = await app.send(`api/orders/${order_id}/documents`);

    expect(response.status).toBe(200);
    expect(response.body.map((document: { id: string }) => document.id)).toEqual([
      "A2025-07-01",
      "A2025-07-02",
      "R2025-07-27",
      "R2025-07-31",
      "G2025-07-01",
      "M2025-07-01",
    ]);
  });

  test("cannot delete order with documents", async () => {
    const order = await getOrder({}, app.dataSource);
    await getInvoiceDocument({ order_id: order.id }, app.dataSource);

    const response = await app.send(`api/orders/${order.id}`, { method: "DELETE" });

    expect(response).toMatchObject(apiError(ErrorCode.FK_CONSTRAINT_DOCUMENT));
  });
});
