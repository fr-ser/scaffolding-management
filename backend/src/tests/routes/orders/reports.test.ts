import { afterEach, describe, expect, test, vi } from "vitest";

import { USER_EMPLOYEE_NAME } from "@/config";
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
  getOffer,
  getOrder,
  getOverdueNotice,
  saveEInvoiceDocument,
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

    test.each([PaymentStatus.open, PaymentStatus.reminded])(
      "get orders for invoices: %s",
      async (status) => {
        const toFind = await getInvoice({ status, payment_target: past }, app.dataSource);
        // not due yet, not issued or already paid
        await getInvoice({ status: PaymentStatus.open, payment_target: future }, app.dataSource);
        await getInvoice({ status: PaymentStatus.initial }, app.dataSource);
        await getInvoice({ status: PaymentStatus.paid }, app.dataSource);

        const response = await getOverdueOrders();

        expect(response).toMatchObject({
          status: 200,
          body: { totalCount: 1, data: [{ id: toFind.order_id, invoices: [{ id: toFind.id }] }] },
        });
      },
    );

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

  describe("open invoices report", () => {
    const getOpenInvoices = (params: Record<string, string> = {}) =>
      app.send("api/orders/reports/open-invoices", { params });

    test("lists the unpaid invoices with their amount, the longest overdue first", async () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date("2026-03-10T12:00:00Z"));
      try {
        const client = getClient({ company_name: "Building Company" });
        const order = await getOrder({ client, title: "New Roof" }, app.dataSource);
        const notDue = await getInvoice(
          { status: PaymentStatus.open, payment_target: "2026-03-12" },
          app.dataSource,
        );
        const reminded = await getInvoice(
          { order, status: PaymentStatus.reminded, payment_target: "2026-02-08" },
          app.dataSource,
        );
        await saveEInvoiceDocument(app.dataSource, {
          id: "2026-02-01",
          order_id: order.id,
          invoice_id: reminded.id,
        });
        await getInvoice({ status: PaymentStatus.initial }, app.dataSource);
        await getInvoice({ status: PaymentStatus.paid }, app.dataSource);

        const response = await getOpenInvoices();

        expect(response).toMatchObject({
          status: 200,
          body: {
            totalCount: 2,
            data: [
              {
                invoice_id: reminded.id,
                document_id: "2026-02-01",
                order_id: order.id,
                order_title: "New Roof",
                client_company_name: "Building Company",
                status: PaymentStatus.reminded,
                days_overdue: 30,
                gross_amount: 23.8,
              },
              { invoice_id: notDue.id, document_id: null, days_overdue: -2, gross_amount: 0 },
            ],
          },
        });
        expect((await getOpenInvoices({ take: "1", skip: "1" })).body).toMatchObject({
          totalCount: 2,
          data: [{ invoice_id: notDue.id }],
        });
      } finally {
        vi.useRealTimers();
      }
    });

    test("is not shown to users who may not see invoices", async () => {
      const response = await app.send("api/orders/reports/open-invoices", {
        userName: USER_EMPLOYEE_NAME,
      });
      expect(response.status).toBe(403);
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
});
