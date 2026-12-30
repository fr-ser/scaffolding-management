import { afterEach, describe, expect, test, vi } from "vitest";

import {
  OfferStatus,
  OrderStatus,
  OverdueNoticePaymentStatus,
  PaymentStatus,
} from "@/global/types/appTypes";
import { useTestApp } from "@/tests/api-utils";
import { clearDatabase } from "@/tests/db";
import {
  getClient,
  getInvoice,
  getInvoiceDocument,
  getOffer,
  getOrder,
  getOverdueNotice,
} from "@/tests/factories";

const past = "2020-01-01";
const future = "2999-01-01";

describe("Order report routes", () => {
  const app = useTestApp();

  afterEach(() => clearDatabase(app.dataSource));

  describe("overdue report", () => {
    const getOverdueOrders = (params: Record<string, string> = {}) =>
      app.send("api/orders/reports/overdue-orders", { params });

    test("get orders for overdue notices", async () => {
      const toFind = await getOverdueNotice(
        { payment_status: OverdueNoticePaymentStatus.partiallyPaid, payment_target: past },
        app.dataSource,
      );
      // not due yet, not issued or already paid
      await getOverdueNotice(
        { payment_status: OverdueNoticePaymentStatus.partiallyPaid, payment_target: future },
        app.dataSource,
      );
      await getOverdueNotice(
        { payment_status: OverdueNoticePaymentStatus.initial },
        app.dataSource,
      );
      await getOverdueNotice({ payment_status: OverdueNoticePaymentStatus.paid }, app.dataSource);

      const response = await getOverdueOrders();

      expect(response).toMatchObject({
        status: 200,
        body: {
          totalCount: 1,
          data: [{ id: toFind.order_id, overdue_notices: [{ id: toFind.id }] }],
        },
      });
    });

    test("get orders for invoices", async () => {
      const toFind = await getInvoice(
        { status: PaymentStatus.open, payment_target: past },
        app.dataSource,
      );
      // not due yet, not issued or already paid
      await getInvoice({ status: PaymentStatus.open, payment_target: future }, app.dataSource);
      await getInvoice({ status: PaymentStatus.initial }, app.dataSource);
      await getInvoice({ status: PaymentStatus.paid }, app.dataSource);

      const response = await getOverdueOrders();

      expect(response).toMatchObject({
        status: 200,
        body: { totalCount: 1, data: [{ id: toFind.order_id, invoices: [{ id: toFind.id }] }] },
      });
    });

    test("get orders for offers", async () => {
      const offerToFind = await getOffer(
        { status: OfferStatus.created, offer_valid_until: past },
        app.dataSource,
      );
      const secondOfferToFind = await getOffer(
        { order: offerToFind.order, status: OfferStatus.created, offer_valid_until: past },
        app.dataSource,
      );
      // not expired yet, not issued or already answered
      await getOffer({ status: OfferStatus.created, offer_valid_until: future }, app.dataSource);
      await getOffer({ status: OfferStatus.initial }, app.dataSource);
      await getOffer({ status: OfferStatus.confirmed }, app.dataSource);
      await getOffer({ status: OfferStatus.rejected }, app.dataSource);

      const response = await getOverdueOrders();

      expect(response).toMatchObject({
        status: 200,
        body: { totalCount: 1, data: [{ id: offerToFind.order_id }] },
      });
      expect(response.body.data[0].offers.map((offer: { id: number }) => offer.id)).toEqual(
        expect.arrayContaining([offerToFind.id, secondOfferToFind.id]),
      );
    });

    test("get orders", async () => {
      const offerToFind = await getOffer(
        { status: OfferStatus.created, offer_valid_until: past },
        app.dataSource,
      );
      await getInvoice({ order: offerToFind.order }, app.dataSource);

      const response = await getOverdueOrders();

      expect(response).toMatchObject({
        status: 200,
        body: {
          totalCount: 1,
          data: [{ id: offerToFind.order_id, offers: [{ id: offerToFind.id }], invoices: [] }],
        },
      });
    });

    test("pages by orders, not by their overdue sub-orders", async () => {
      const newerOrder = await getOrder({ created_at: 200 }, app.dataSource);
      const olderOrder = await getOrder({ created_at: 100 }, app.dataSource);
      for (const order of [newerOrder, newerOrder, newerOrder, olderOrder]) {
        await getInvoice(
          { order, status: PaymentStatus.open, payment_target: past },
          app.dataSource,
        );
      }

      const firstPage = await getOverdueOrders({ take: "1" });
      expect(firstPage.body).toMatchObject({ totalCount: 2, data: [{ id: newerOrder.id }] });
      expect(firstPage.body.data).toHaveLength(1);
      expect(firstPage.body.data[0].invoices).toHaveLength(3);

      const secondPage = await getOverdueOrders({ take: "1", skip: "1" });
      expect(secondPage.body.data.map((order: { id: string }) => order.id)).toEqual([
        olderOrder.id,
      ]);
    });

    test("compares with today's business date", async () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      // 00:30 in Germany is still the previous day in UTC
      vi.setSystemTime(new Date("2026-03-10T23:30:00Z"));
      try {
        const dueYesterday = await getInvoice(
          { status: PaymentStatus.open, payment_target: "2026-03-10" },
          app.dataSource,
        );
        const response = await getOverdueOrders();
        expect(response.body.data.map((order: { id: string }) => order.id)).toEqual([
          dueYesterday.order_id,
        ]);
      } finally {
        vi.useRealTimers();
      }
    });
  });

  test("get prepared orders", async () => {
    const orderToFind = await getOrder({ status: OrderStatus.preparation }, app.dataSource);
    await getOrder({ status: OrderStatus.finished }, app.dataSource); // should not be found

    const response = await app.send("api/orders/reports/prepared-orders");

    expect(response).toMatchObject({
      status: 200,
      body: { totalCount: 1, data: [{ id: orderToFind.id, client: expect.anything() }] },
    });
  });

  test("the search of the reports only finds orders that belong to them", async () => {
    const getIds = async (report: string, search: string) => {
      const response = await app.send(`api/orders/reports/${report}`, { params: { search } });
      expect(response.status).toBe(200);
      return response.body.data.map(({ id }: { id: string }) => id);
    };
    const client = getClient({ company_name: "Roofs Ltd" });
    const status = OrderStatus.preparation;
    const [overdue, other] = [
      await getOrder({ id: "A1", client, title: "Main Street 5", status }, app.dataSource),
      await getOrder({ id: "A2", title: "Main Street 7", status }, app.dataSource),
    ];
    // the client and title match, but nothing is overdue and the scaffolding is not set up
    await getOrder(
      { id: "A3", client, title: "Main Street 9", status: OrderStatus.finished },
      app.dataSource,
    );
    for (const order of [overdue, other]) {
      await getInvoice({ order, status: PaymentStatus.open, payment_target: past }, app.dataSource);
    }
    await getInvoiceDocument({ id: "2026-12-01", order_id: "A1" }, app.dataSource);

    for (const report of ["overdue-orders", "prepared-orders"]) {
      expect(await getIds(report, "roofs main")).toEqual(["A1"]);
      expect(await getIds(report, "2026-12-01")).toEqual(["A1"]);
      expect((await getIds(report, "main street")).sort()).toEqual(["A1", "A2"]);
      expect(await getIds(report, "unknown")).toEqual([]);
    }
  });
});
