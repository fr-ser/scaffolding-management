import { describe, expect, test } from "vitest";

import { MakeInvoiceDocumentItemStrict1792000000000 } from "@/migrations/1792000000000-make-invoice-document-item-strict";
import { FixArticleMillisecondTimestamps1793000000000 } from "@/migrations/1793000000000-fix-article-millisecond-timestamps";
import { useMigratedDatabase } from "@/tests/db";

describe("fix article millisecond timestamps migration", () => {
  const database = useMigratedDatabase(MakeInvoiceDocumentItemStrict1792000000000);

  test("converts millisecond creation timestamps to seconds and keeps the others", async () => {
    const articles = [
      ["Art1", 1747975416655, 1796495609.202],
      ["Art2", 1747975728976, 1747975728976],
      ["Art3", 1743447149.5, 1743447149.5],
    ];
    for (const [id, createdAt, updatedAt] of articles) {
      await database.dataSource.query(
        `INSERT INTO "article" ("id", "created_at", "updated_at", "kind", "title", "description") ` +
          `VALUES (?, ?, ?, 'Artikel', 'Title', 'Text')`,
        [id, createdAt, updatedAt],
      );
    }
    const before = Date.now() / 1000;
    const queryRunner = database.dataSource.createQueryRunner();
    await new FixArticleMillisecondTimestamps1793000000000().up(queryRunner);
    await queryRunner.release();

    const rows = await database.dataSource.query(
      `SELECT "id", "created_at", "updated_at" FROM "article" ORDER BY "id"`,
    );
    expect(rows.map((row: { created_at: number }) => row.created_at)).toEqual([
      1747975416.655, 1747975728.976, 1743447149.5,
    ]);
    // the trigger sets updated_at of the corrected articles
    expect(rows[0].updated_at).toBeGreaterThanOrEqual(Math.floor(before));
    expect(rows[1].updated_at).toBeGreaterThanOrEqual(Math.floor(before));
    expect(rows[2].updated_at).toBe(1743447149.5);
  });
});
