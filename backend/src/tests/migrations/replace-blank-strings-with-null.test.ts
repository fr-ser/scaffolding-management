import { describe, expect, test } from "vitest";

import { AddCreditNoteDocumentOrderIdIndex1787000000000 } from "@/migrations/1787000000000-add-credit-note-document-order-id-index";
import { ReplaceBlankStringsWithNull1788000000000 } from "@/migrations/1788000000000-replace-blank-strings-with-null";
import { useMigratedDatabase } from "@/tests/db";

describe("replace blank strings with null migration", () => {
  const database = useMigratedDatabase(AddCreditNoteDocumentOrderIdIndex1787000000000);

  test("sets blank values of nullable text columns to null and keeps other values", async () => {
    await database.dataSource.query(
      `INSERT INTO "client" ("id", "first_name", "last_name", "company_name", "city", "vat_id") ` +
        `VALUES ('K1', '', ' \t' || char(10), ' Company ', 'City', '  ')`,
    );
    await database.dataSource.query(
      `INSERT INTO "order" ("id", "client_id", "title", "description", "status", "can_have_cash_discount") ` +
        `VALUES ('A1', 'K1', 'Title', ' ', 'Angebot', 0)`,
    );

    const queryRunner = database.dataSource.createQueryRunner();
    await new ReplaceBlankStringsWithNull1788000000000().up(queryRunner);
    await queryRunner.release();

    expect(
      await database.dataSource.query(
        `SELECT "first_name", "last_name", "company_name", "city", "vat_id" FROM "client"`,
      ),
    ).toEqual([
      { first_name: null, last_name: null, company_name: " Company ", city: "City", vat_id: null },
    ]);
    expect(await database.dataSource.query(`SELECT "title", "description" FROM "order"`)).toEqual([
      { title: "Title", description: null },
    ]);
  });
});
