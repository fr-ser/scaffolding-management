import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { OfferStatus, OverdueNoticePaymentStatus, PaymentStatus } from "@/global/types/appTypes";
import {
  getOverdueInvoices,
  getOverdueOffers,
  getOverdueOverdueNotices,
} from "@/tasks/overdue_email/data";
import { useTestApp } from "@/tests/api-utils";
import { clearDatabase } from "@/tests/db";
import { getInvoice, getOffer, getOverdueNotice } from "@/tests/factories";

const today = "2026-05-10";
const yesterday = "2026-05-09";

describe("overdue email", () => {
  const app = useTestApp();

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${today}T10:00:00Z`) });
  });

  afterEach(async () => {
    vi.useRealTimers();
    await clearDatabase(app.dataSource);
  });

  test("lists offers without an answer after their last valid day", async () => {
    const overdue = await getOffer(
      { status: OfferStatus.created, offer_valid_until: yesterday },
      app.dataSource,
    );
    await getOffer({ status: OfferStatus.created, offer_valid_until: today }, app.dataSource);
    await getOffer({ status: OfferStatus.confirmed, offer_valid_until: yesterday }, app.dataSource);

    expect(await getOverdueOffers(app.dataSource)).toMatchObject([
      { id: overdue.id, order: { id: overdue.order_id } },
    ]);
  });

  test("lists unpaid invoices after their payment target, except reminded ones", async () => {
    const overdue = await getInvoice(
      { status: PaymentStatus.open, payment_target: yesterday },
      app.dataSource,
    );
    await getInvoice({ status: PaymentStatus.open, payment_target: today }, app.dataSource);
    await getInvoice({ status: PaymentStatus.reminded, payment_target: yesterday }, app.dataSource);

    expect(await getOverdueInvoices(app.dataSource)).toMatchObject([
      { id: overdue.id, order: { id: overdue.order_id } },
    ]);
  });

  test("lists overdue notices that are not fully paid after their payment target", async () => {
    const statuses = [OverdueNoticePaymentStatus.open, OverdueNoticePaymentStatus.partiallyPaid];
    const overdue = [];
    for (const payment_status of statuses) {
      overdue.push(
        await getOverdueNotice({ payment_status, payment_target: yesterday }, app.dataSource),
      );
      await getOverdueNotice({ payment_status, payment_target: today }, app.dataSource);
    }
    await getOverdueNotice(
      { payment_status: OverdueNoticePaymentStatus.paid, payment_target: yesterday },
      app.dataSource,
    );

    expect(await getOverdueOverdueNotices(app.dataSource)).toMatchObject(
      overdue.map(({ id, order_id }) => ({ id, order: { id: order_id } })),
    );
  });
});
