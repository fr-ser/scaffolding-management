import { beforeAll, describe, expect, test } from "vitest";

import { DIAGNOSTICS_USER, SYSADMIN_USER, USER_ADMIN_NAME, USER_EMPLOYEE_NAME } from "@/config";
import { AssistantConnection } from "@/db/entities/assistant_connection";
import { Client } from "@/db/entities/client";
import { LastPageLoad } from "@/db/entities/last_page_load";
import { Order } from "@/db/entities/order";
import {
  ArticleKind,
  OfferStatus,
  OverdueNoticeLevel,
  OverdueNoticePaymentStatus,
  PaymentStatus,
} from "@/global/types/appTypes";
import { DatabaseOverviewEntry } from "@/global/types/backendTypes";
import { useTestApp } from "@/tests/api-utils";
import {
  getClient,
  getCreditNote,
  getInvoice,
  getInvoiceDocument,
  getOffer,
  getOrder,
  getOverdueNotice,
} from "@/tests/factories";

describe("Database overview route", () => {
  const app = useTestApp();

  // configured in .env.development
  const getOverview = (userName = SYSADMIN_USER!.name) =>
    app.send("api/database/overview", { userName });

  beforeAll(async () => {
    const repository = app.dataSource.getRepository(Client);
    // the row that was changed last is not the newest one
    await repository.save(getClient({ created_at: 1_700_000_000, updated_at: 1_850_000_000.5 }));
    await repository.save(getClient({ created_at: 1_800_000_000.5, updated_at: 1_800_000_000.5 }));
    await repository.save(getClient({ created_at: 1_600_000_000 }));
  });

  test("is allowed only for the system administrator and the diagnostics user", async () => {
    for (const userName of [SYSADMIN_USER!.name, DIAGNOSTICS_USER!.name]) {
      expect((await getOverview(userName)).status, userName).toBe(200);
    }
    for (const userName of [USER_ADMIN_NAME, USER_EMPLOYEE_NAME]) {
      expect((await getOverview(userName)).status, userName).toBe(403);
    }
  });

  test("returns the count and the latest change of each major entity", async () => {
    const response = await getOverview();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.body).toEqual([
      { table: "client", count: 3, last_updated_at: 1_850_000_000.5 },
      { table: "article", count: 0, last_updated_at: null },
      { table: "order", count: 0, last_updated_at: null },
      { table: "offer", count: 0, last_updated_at: null },
      { table: "invoice", count: 0, last_updated_at: null },
      { table: "credit_note", count: 0, last_updated_at: null },
      { table: "overdue_notice", count: 0, last_updated_at: null },
      { table: "offer_document", count: 0, last_updated_at: null },
      { table: "invoice_document", count: 0, last_updated_at: null },
      { table: "credit_note_document", count: 0, last_updated_at: null },
      { table: "overdue_notice_document", count: 0, last_updated_at: null },
    ]);
  });
});

describe("Changes in the database overview", () => {
  const app = useTestApp();

  async function getLastUpdatedAt(table: string): Promise<number> {
    const { body } = await app.send("api/database/overview", { userName: SYSADMIN_USER!.name });
    return body.find((entry: DatabaseOverviewEntry) => entry.table === table).last_updated_at;
  }

  test("include a new record", async () => {
    const before = Date.now() / 1000;
    const { status } = await app.send("api/clients", {
      method: "POST",
      body: { last_name: "New client" },
    });
    expect(status).toBe(200);
    // the clock of SQLite may be behind by a few milliseconds
    expect(await getLastUpdatedAt("client")).toBeGreaterThan(before - 1);
  });

  // the factories store 1 as updated_at
  test.each([
    { table: "offer", path: "offers", create: getOffer },
    { table: "invoice", path: "invoices", create: getInvoice },
    { table: "credit_note", path: "credit_notes", create: getCreditNote },
  ])("include an edit of only the items of $table", async ({ table, path, create }) => {
    const { id } = await create({}, app.dataSource);
    expect(await getLastUpdatedAt(table)).toBe(1);

    const item = { kind: ArticleKind.heading, title: "New title", description: "New text" };
    const response = await app.send(`api/orders/${path}/${id}`, {
      method: "PATCH",
      body: { items: [item] },
    });

    expect(response.status).toBe(200);
    expect(await getLastUpdatedAt(table)).toBeGreaterThan(1);
  });

  test("include an edit of only the invoice documents of an overdue notice", async () => {
    const order = await getOrder({}, app.dataSource);
    const { id } = await getOverdueNotice({ order }, app.dataSource);
    const invoiceDocument = await getInvoiceDocument({ order_id: order.id }, app.dataSource);
    expect(await getLastUpdatedAt("overdue_notice")).toBe(1);

    const response = await app.send(`api/orders/overdue_notices/${id}`, {
      method: "PATCH",
      body: { invoice_documents: [invoiceDocument.id] },
    });

    expect(response.status).toBe(200);
    expect(await getLastUpdatedAt("overdue_notice")).toBeGreaterThan(1);
  });
});

describe("Adding a sub-order", () => {
  const app = useTestApp();

  test.each([
    {
      path: "offers",
      body: {
        status: OfferStatus.initial,
        offer_date: "2026-12-01",
        offer_valid_until: "2026-12-15",
        items: [],
      },
    },
    {
      path: "invoices",
      body: {
        status: PaymentStatus.initial,
        invoice_date: "2026-12-01",
        payment_target: "2026-12-15",
        service_dates: ["2026-12-01"],
        items: [],
      },
    },
    {
      path: "credit_notes",
      body: { status: PaymentStatus.initial, credit_date: "2026-12-01", items: [] },
      references: "referenced_invoice_document_ids",
    },
    {
      path: "overdue_notices",
      body: {
        notice_date: "2026-12-01",
        payments_until: "2026-12-01",
        payment_target: "2026-12-15",
        payment_status: OverdueNoticePaymentStatus.initial,
        notice_level: OverdueNoticeLevel.first,
        notice_costs: 1,
      },
      references: "invoice_documents",
    },
  ])("($path) changes only its own order", async ({ path, body, references }) => {
    // the factories store 1 as updated_at
    const order = await getOrder({}, app.dataSource);
    const otherOrder = await getOrder({}, app.dataSource);
    const invoiceDocument = await getInvoiceDocument(
      { id: `document-${path}`, order_id: order.id },
      app.dataSource,
    );

    const response = await app.send(`api/orders/${path}`, {
      method: "POST",
      body: {
        ...body,
        order_id: order.id,
        ...(references && { [references]: [invoiceDocument.id] }),
      },
    });

    expect(response.status).toBe(200);
    const repository = app.dataSource.getRepository(Order);
    expect((await repository.findOneByOrFail({ id: order.id })).updated_at).toBeGreaterThan(1);
    expect((await repository.findOneByOrFail({ id: otherOrder.id })).updated_at).toBe(1);
  });
});

describe("Last page loads route", () => {
  const app = useTestApp();

  const getLastPageLoads = (userName = SYSADMIN_USER!.name) =>
    app.send("api/database/last-page-loads", { userName });

  const pageLoad = {
    device_type: "desktop",
    os: "Windows NT 10.0",
    browser: "Chrome 143.0.0.0",
    screen_width: 1920,
    screen_height: 1080,
    window_width: 1903,
    window_height: 959,
    pixel_ratio: 1.25,
    touch_points: 0,
    user_agent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
  };

  beforeAll(async () => {
    const repository = app.dataSource.getRepository(LastPageLoad);
    await repository.insert({
      ...pageLoad,
      user_name: USER_ADMIN_NAME,
      created_at: 1_600_000_000,
      updated_at: 1_700_000_000,
    });
    await repository.insert({
      ...pageLoad,
      user_name: USER_EMPLOYEE_NAME,
      created_at: 1_600_000_000,
      updated_at: 1_800_000_000.5,
      device_type: null,
      os: null,
      browser: null,
      user_agent: null,
    });

    const connection = {
      user_name: USER_ADMIN_NAME,
      client_id: "client",
      credentials_hash: "credentials",
      last_refresh: 1_700_000_000,
      valid_until: 1_900_000_000,
    };
    await app.dataSource.getRepository(AssistantConnection).insert([
      {
        ...connection,
        id: "1",
        client_name: "Last used",
        refresh_token_hash: "1",
        last_use: 1_750_000_000.5,
      },
      {
        ...connection,
        id: "2",
        client_name: "Used before",
        refresh_token_hash: "2",
        last_use: 1_740_000_000,
      },
    ]);
  });

  test("is allowed only for the system administrator and the diagnostics user", async () => {
    for (const userName of [SYSADMIN_USER!.name, DIAGNOSTICS_USER!.name]) {
      expect((await getLastPageLoads(userName)).status, userName).toBe(200);
    }
    for (const userName of [USER_ADMIN_NAME, USER_EMPLOYEE_NAME]) {
      expect((await getLastPageLoads(userName)).status, userName).toBe(403);
    }
  });

  test("returns the latest page load and assistant use of each user, the latest page load first", async () => {
    const response = await getLastPageLoads();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.body).toEqual([
      {
        ...pageLoad,
        user_name: USER_EMPLOYEE_NAME,
        created_at: 1_600_000_000,
        updated_at: 1_800_000_000.5,
        device_type: null,
        os: null,
        browser: null,
        user_agent: null,
        last_assistant_use: null,
      },
      {
        ...pageLoad,
        user_name: USER_ADMIN_NAME,
        created_at: 1_600_000_000,
        updated_at: 1_700_000_000,
        last_assistant_use: { client_name: "Last used", last_use: 1_750_000_000.5 },
      },
    ]);
  });
});
