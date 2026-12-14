import { describe, expect, test } from "vitest";

import { Init1725292732890 } from "@/migrations/1725292732890-init";
import { StandardizeArticleUnits1790000000000 } from "@/migrations/1790000000000-standardize-article-units";
import { useMigratedDatabase } from "@/tests/db";

describe("standardize article units migration", () => {
  const database = useMigratedDatabase(Init1725292732890);

  test("replaces legacy article units and keeps all other units", async () => {
    const units = ["Stck", "St", "Pauschal", "psch", "m", "mWo", "m²Wo", "lfm", "Seiten", null];
    for (const [index, unit] of units.entries()) {
      await database.dataSource.query(
        `INSERT INTO "article" ("id", "kind", "title", "description", "unit") VALUES (?, 'Artikel', 'Title', 'Text', ?)`,
        [`Art${index + 1}`, unit],
      );
    }
    const queryRunner = database.dataSource.createQueryRunner();
    await new StandardizeArticleUnits1790000000000().up(queryRunner);
    await queryRunner.release();

    const articles = await database.dataSource.query(`SELECT "unit" FROM "article" ORDER BY rowid`);
    expect(articles.map((article: { unit: string | null }) => article.unit)).toEqual([
      "Stk",
      "Stk",
      "pauschal",
      "pauschal",
      "m",
      "m/Wo",
      "m²/Wo",
      "lfm",
      "Seiten",
      null,
    ]);
  });
});
