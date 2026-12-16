import { beforeAll, describe, expect, test } from "vitest";

import { READONLY_USER, SYSADMIN_USER, USER_ADMIN_NAME, USER_EMPLOYEE_NAME } from "@/config";
import { Client } from "@/db/entities/client";
import { useTestApp } from "@/tests/api-utils";
import { getClient } from "@/tests/factories";

describe("Database overview route", () => {
  const app = useTestApp();

  // configured in .env.development
  const getOverview = (userName = SYSADMIN_USER!.name) =>
    app.send("api/database/overview", { userName });

  beforeAll(async () => {
    const repository = app.dataSource.getRepository(Client);
    await repository.save(getClient({ created_at: 1_700_000_000 }));
    await repository.save(getClient({ created_at: 1_800_000_000.5 }));
    await repository.save(getClient({ created_at: 1_600_000_000 }));
  });

  test("is allowed only for the system administrator and the read-only user", async () => {
    for (const userName of [SYSADMIN_USER!.name, READONLY_USER!.name]) {
      expect((await getOverview(userName)).status, userName).toBe(200);
    }
    for (const userName of [USER_ADMIN_NAME, USER_EMPLOYEE_NAME]) {
      expect((await getOverview(userName)).status, userName).toBe(403);
    }
  });

  test("returns the count and newest creation time of each major entity", async () => {
    const response = await getOverview();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.body).toEqual([
      { table: "client", count: 3, last_created_at: 1_800_000_000.5 },
      { table: "article", count: 0, last_created_at: null },
      { table: "order", count: 0, last_created_at: null },
      { table: "offer", count: 0, last_created_at: null },
      { table: "invoice", count: 0, last_created_at: null },
      { table: "credit_note", count: 0, last_created_at: null },
      { table: "overdue_notice", count: 0, last_created_at: null },
      { table: "offer_document", count: 0, last_created_at: null },
      { table: "invoice_document", count: 0, last_created_at: null },
      { table: "credit_note_document", count: 0, last_created_at: null },
      { table: "overdue_notice_document", count: 0, last_created_at: null },
    ]);
  });
});
