import { mkdtempSync } from "node:fs";
import { rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { DataSource } from "typeorm";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { getDataSourceConfig } from "@/db/dataSource";
import { Init1725292732890 } from "@/migrations/1725292732890-init";
import { RemoveSubId1791000000000 } from "@/migrations/1791000000000-remove-sub-id";

describe("remove sub_id migration", () => {
  const temporaryDirectory = mkdtempSync(path.join(os.tmpdir(), "test-"));
  let dataSource: DataSource;

  beforeAll(async () => {
    dataSource = new DataSource({
      ...getDataSourceConfig(path.join(temporaryDirectory, "test.db")),
      migrations: [Init1725292732890],
    });
    await dataSource.initialize();
    await dataSource.runMigrations({ transaction: "all" });
  });

  afterAll(async () => {
    await dataSource.destroy();
    await rm(temporaryDirectory, { recursive: true });
  });

  async function getColumns(table: string): Promise<string[]> {
    const columns = await dataSource.query(`PRAGMA table_info("${table}")`);
    return columns.map((column: { name: string }) => column.name);
  }

  test("drops the sub_id columns and keeps the rows", async () => {
    await dataSource.query(`INSERT INTO "client" ("id") VALUES ('K1')`);
    await dataSource.query(`
      INSERT INTO "order" ("id", "client_id", "status", "title", "can_have_cash_discount")
      VALUES ('A1', 'K1', 'Angebot', 'Order title', 0)
    `);
    await dataSource.query(`
      INSERT INTO "invoice" ("id", "order_id", "sub_id", "service_dates", "invoice_date", "payment_target", "status")
      VALUES (1, 'A1', 'R1', '["2026-01-01"]', '2026-01-10', '2026-01-17', '-')
    `);
    await dataSource.query(`
      INSERT INTO "overdue_notice" (
        "id", "order_id", "sub_id", "notice_date", "payments_until", "payment_target",
        "notice_level", "payment_status", "notice_costs"
      )
      VALUES (1, 'A1', 'M1', '2026-02-01', '2026-02-01', '2026-02-08', '1. Mahnung', '-', 5)
    `);

    const queryRunner = dataSource.createQueryRunner();
    await new RemoveSubId1791000000000().up(queryRunner);
    await queryRunner.release();

    expect(await getColumns("invoice")).not.toContain("sub_id");
    expect(await getColumns("overdue_notice")).not.toContain("sub_id");
    expect(await dataSource.query(`SELECT "id", "order_id" FROM "invoice"`)).toEqual([
      { id: 1, order_id: "A1" },
    ]);
    expect(await dataSource.query(`SELECT "id", "order_id" FROM "overdue_notice"`)).toEqual([
      { id: 1, order_id: "A1" },
    ]);
  });
});
