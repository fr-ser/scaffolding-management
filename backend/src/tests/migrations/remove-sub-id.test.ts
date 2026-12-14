import { describe, expect, test } from "vitest";

import { Init1725292732890 } from "@/migrations/1725292732890-init";
import { RemoveSubId1791000000000 } from "@/migrations/1791000000000-remove-sub-id";
import { useMigratedDatabase } from "@/tests/db";

describe("remove sub_id migration", () => {
  const database = useMigratedDatabase(Init1725292732890);

  async function getColumns(table: string): Promise<string[]> {
    const columns = await database.dataSource.query(`PRAGMA table_info("${table}")`);
    return columns.map((column: { name: string }) => column.name);
  }

  test("drops the sub_id columns and keeps the rows", async () => {
    await database.dataSource.query(`INSERT INTO "client" ("id") VALUES ('K1')`);
    await database.dataSource.query(`
      INSERT INTO "order" ("id", "client_id", "status", "title", "can_have_cash_discount")
      VALUES ('A1', 'K1', 'Angebot', 'Order title', 0)
    `);
    await database.dataSource.query(`
      INSERT INTO "invoice" ("id", "order_id", "sub_id", "service_dates", "invoice_date", "payment_target", "status")
      VALUES (1, 'A1', 'R1', '["2026-01-01"]', '2026-01-10', '2026-01-17', '-')
    `);
    await database.dataSource.query(`
      INSERT INTO "overdue_notice" (
        "id", "order_id", "sub_id", "notice_date", "payments_until", "payment_target",
        "notice_level", "payment_status", "notice_costs"
      )
      VALUES (1, 'A1', 'M1', '2026-02-01', '2026-02-01', '2026-02-08', '1. Mahnung', '-', 5)
    `);

    const queryRunner = database.dataSource.createQueryRunner();
    await new RemoveSubId1791000000000().up(queryRunner);
    await queryRunner.release();

    expect(await getColumns("invoice")).not.toContain("sub_id");
    expect(await getColumns("overdue_notice")).not.toContain("sub_id");
    expect(await database.dataSource.query(`SELECT "id", "order_id" FROM "invoice"`)).toEqual([
      { id: 1, order_id: "A1" },
    ]);
    expect(
      await database.dataSource.query(`SELECT "id", "order_id" FROM "overdue_notice"`),
    ).toEqual([{ id: 1, order_id: "A1" }]);
  });
});
