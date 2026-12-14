import { describe, expect, test } from "vitest";

import { ReplaceBlankStringsWithNull1788000000000 } from "@/migrations/1788000000000-replace-blank-strings-with-null";
import { HarmonizeDates1789000000000 } from "@/migrations/1789000000000-harmonize-dates";
import { useMigratedDatabase } from "@/tests/db";

describe("harmonize dates migration", () => {
  const database = useMigratedDatabase(ReplaceBlankStringsWithNull1788000000000);

  test("converts timestamps to German calendar dates and renames offered_at", async () => {
    await database.dataSource.query(
      `INSERT INTO "client" ("id", "birthday") VALUES ('K1', '1985-03-07T23:00:00.000Z'), ('K2', NULL)`,
    );
    await database.dataSource.query(
      `INSERT INTO "order" ("id", "client_id", "title", "status", "can_have_cash_discount") ` +
        `VALUES ('A1', 'K1', 'Title', 'Angebot', 0)`,
    );
    // Summer time (UTC+2), winter time (UTC+1), a time during the day and a plain date
    await database.dataSource.query(
      `INSERT INTO "offer" ("order_id", "status", "offered_at", "offer_valid_until") ` +
        `VALUES ('A1', '-', '2026-06-30T22:00:00.000Z', '2026-12-16T07:32:15.967Z'), ` +
        `('A1', '-', '2026-01-01', '1992-12-12T00:00:00.000Z')`,
    );
    await database.dataSource.query(
      `INSERT INTO "invoice" ("order_id", "service_dates", "invoice_date", "payment_target", "status") ` +
        `VALUES ('A1', '["2025-02-27T23:00:00.000Z","2025-03-01"]', '2025-02-27T23:00:00.000Z', ` +
        `'2025-03-07', '-')`,
    );
    await database.dataSource.query(
      `INSERT INTO "credit_note" ("order_id", "credit_date", "status") ` +
        `VALUES ('A1', '2026-03-23T14:23:23.816Z', '-')`,
    );
    await database.dataSource.query(
      `INSERT INTO "credit_note_document" ("id", "creation_date", "order_id", "client_id", ` +
        `"order_title", "credit_note_id", "credit_date", "invoice_references") ` +
        `VALUES ('G1', '2026-03-23', 'A1', 'K1', 'Title', 1, '2026-03-23T14:23:23.816Z', ` +
        `'[{"invoice_document_id":"R1","invoice_date":"2025-10-25T22:00:00.000Z"}]')`,
    );

    const queryRunner = database.dataSource.createQueryRunner();
    await new HarmonizeDates1789000000000().up(queryRunner);
    await queryRunner.release();

    expect(
      await database.dataSource.query(`SELECT "birthday" FROM "client" ORDER BY "id"`),
    ).toEqual([{ birthday: "1985-03-08" }, { birthday: null }]);
    expect(
      await database.dataSource.query(
        `SELECT "offer_date", "offer_valid_until" FROM "offer" ORDER BY "id"`,
      ),
    ).toEqual([
      { offer_date: "2026-07-01", offer_valid_until: "2026-12-16" },
      { offer_date: "2026-01-01", offer_valid_until: "1992-12-12" },
    ]);
    expect(
      await database.dataSource.query(
        `SELECT "service_dates", "invoice_date", "payment_target" FROM "invoice"`,
      ),
    ).toEqual([
      {
        service_dates: '["2025-02-28","2025-03-01"]',
        invoice_date: "2025-02-28",
        payment_target: "2025-03-07",
      },
    ]);
    expect(await database.dataSource.query(`SELECT "credit_date" FROM "credit_note"`)).toEqual([
      { credit_date: "2026-03-23" },
    ]);
    expect(
      await database.dataSource.query(
        `SELECT "credit_date", "invoice_references" FROM "credit_note_document"`,
      ),
    ).toEqual([
      {
        credit_date: "2026-03-23",
        invoice_references: '[{"invoice_document_id":"R1","invoice_date":"2025-10-26"}]',
      },
    ]);
  });
});
