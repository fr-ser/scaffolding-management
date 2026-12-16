import { describe, expect, test } from "vitest";

import { MakeInvoiceDocumentItemStrict1792000000000 } from "@/migrations/1792000000000-make-invoice-document-item-strict";
import { FixArticleMillisecondTimestamps1793000000000 } from "@/migrations/1793000000000-fix-article-millisecond-timestamps";
import { useMigratedDatabase } from "@/tests/db";

describe("fix article millisecond timestamps migration", () => {
  const database = useMigratedDatabase(MakeInvoiceDocumentItemStrict1792000000000);

  test("converts millisecond timestamps to seconds and keeps the others", async () => {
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
    const queryRunner = database.dataSource.createQueryRunner();
    await new FixArticleMillisecondTimestamps1793000000000().up(queryRunner);
    await queryRunner.release();

    expect(
      await database.dataSource.query(
        `SELECT "id", "created_at", "updated_at" FROM "article" ORDER BY "id"`,
      ),
    ).toEqual([
      { id: "Art1", created_at: 1747975416.655, updated_at: 1796495609.202 },
      { id: "Art2", created_at: 1747975728.976, updated_at: 1747975728.976 },
      { id: "Art3", created_at: 1743447149.5, updated_at: 1743447149.5 },
    ]);

    // the trigger is back
    await database.dataSource.query(`UPDATE "article" SET "title" = 'Changed' WHERE "id" = 'Art3'`);
    const [changed] = await database.dataSource.query(
      `SELECT "updated_at" FROM "article" WHERE "id" = 'Art3'`,
    );
    expect(changed.updated_at).toBeGreaterThan(1743447149.5);
  });
});
