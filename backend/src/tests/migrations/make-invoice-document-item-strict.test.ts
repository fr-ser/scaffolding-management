import { beforeAll, describe, expect, test } from "vitest";

import { RemoveSubId1791000000000 } from "@/migrations/1791000000000-remove-sub-id";
import { MakeInvoiceDocumentItemStrict1792000000000 } from "@/migrations/1792000000000-make-invoice-document-item-strict";
import { useMigratedDatabase } from "@/tests/db";

describe("make invoice_document_item STRICT migration", () => {
  const database = useMigratedDatabase(RemoveSubId1791000000000);
  const migration = new MakeInvoiceDocumentItemStrict1792000000000();

  async function isStrict(): Promise<boolean> {
    const [{ sql }] = await database.dataSource.query(
      `SELECT "sql" FROM "sqlite_master" WHERE "name" = 'invoice_document_item'`,
    );
    return /\)\s*STRICT\s*$/.test(sql);
  }

  async function getItems() {
    return database.dataSource.query(
      `SELECT "id", "kind", "title", "unit", "price", "amount", "invoice_document_id"
       FROM "invoice_document_item" ORDER BY "id"`,
    );
  }

  async function runMigration(direction: "up" | "down") {
    const queryRunner = database.dataSource.createQueryRunner();
    await migration[direction](queryRunner);
    await queryRunner.release();
  }

  beforeAll(async () => {
    await database.dataSource.query(`INSERT INTO "client" ("id") VALUES ('K1')`);
    await database.dataSource.query(`
      INSERT INTO "order" ("id", "client_id", "status", "title", "can_have_cash_discount")
      VALUES ('A1', 'K1', 'Angebot', 'Order title', 0)
    `);
    await database.dataSource.query(`
      INSERT INTO "invoice" ("id", "order_id", "service_dates", "invoice_date", "payment_target", "status")
      VALUES (1, 'A1', '["2026-01-01"]', '2026-01-10', '2026-01-17', '-')
    `);
    await database.dataSource.query(`
      INSERT INTO "invoice_document" (
        "id", "creation_date", "client_id", "order_title", "order_id", "invoice_id",
        "service_dates", "invoice_date", "payment_target", "can_have_cash_discount"
      )
      VALUES ('R1', '2026-01-10', 'K1', 'Order title', 'A1', 1, '["2026-01-01"]', '2026-01-10', '2026-01-17', 0)
    `);
    await database.dataSource.query(`
      INSERT INTO "invoice_document_item"
        ("id", "kind", "title", "description", "unit", "price", "amount", "invoice_document_id")
      VALUES
        (1, 'Artikel', 'Item', 'Description', 'm', 10.5, 2, 'R1'),
        (2, 'Hinweis', 'Heading', 'Description', NULL, NULL, NULL, 'R1'),
        (3, 'Artikel', 'Deleted item', 'Description', 'm', 1, 1, 'R1')
    `);
    await database.dataSource.query(`DELETE FROM "invoice_document_item" WHERE "id" = 3`);
  });

  test("rebuilds the table as STRICT and keeps the rows", async () => {
    const itemsBefore = await getItems();
    expect(await isStrict()).toBe(false);

    await runMigration("up");

    expect(await isStrict()).toBe(true);
    expect(await getItems()).toEqual(itemsBefore);
    expect(itemsBefore).toHaveLength(2);
  });

  test("keeps the foreign key and the AUTOINCREMENT counter", async () => {
    expect(
      await database.dataSource.query(`PRAGMA foreign_key_list("invoice_document_item")`),
    ).toMatchObject([
      { table: "invoice_document", from: "invoice_document_id", to: "id", on_delete: "CASCADE" },
    ]);

    await database.dataSource.query(`
      INSERT INTO "invoice_document_item" ("kind", "title", "description", "invoice_document_id")
      VALUES ('Hinweis', 'New', 'Description', 'R1')
    `);
    const [{ id }] = await database.dataSource.query(
      `SELECT max("id") AS "id" FROM "invoice_document_item"`,
    );
    expect(id).toBe(4);
  });

  test("rejects values that do not match the column type", async () => {
    await expect(
      database.dataSource.query(`
        INSERT INTO "invoice_document_item" ("kind", "title", "description", "price", "invoice_document_id")
        VALUES ('Artikel', 'Item', 'Description', 'not a number', 'R1')
      `),
    ).rejects.toThrow(/cannot store TEXT value in REAL column/);
  });

  test("down restores the table without STRICT", async () => {
    const itemsBefore = await getItems();

    await runMigration("down");

    expect(await isStrict()).toBe(false);
    expect(await getItems()).toEqual(itemsBefore);
  });
});
