import { mkdtempSync } from "node:fs";
import { rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { DataSource } from "typeorm";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { getDataSourceConfig } from "@/db/dataSource";
import { Init1725292732890 } from "@/migrations/1725292732890-init";
import { StandardizeArticleUnits1790000000000 } from "@/migrations/1790000000000-standardize-article-units";

describe("standardize article units migration", () => {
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

  test("replaces legacy article units and keeps all other units", async () => {
    const units = ["Stck", "St", "Pauschal", "psch", "m", "mWo", "m²Wo", "lfm", "Seiten", null];
    for (const [index, unit] of units.entries()) {
      await dataSource.query(
        `INSERT INTO "article" ("id", "kind", "title", "description", "unit") VALUES (?, 'Artikel', 'Title', 'Text', ?)`,
        [`Art${index + 1}`, unit],
      );
    }
    const queryRunner = dataSource.createQueryRunner();
    await new StandardizeArticleUnits1790000000000().up(queryRunner);
    await queryRunner.release();

    const articles = await dataSource.query(`SELECT "unit" FROM "article" ORDER BY rowid`);
    expect(articles.map((article: { unit: string | null }) => article.unit)).toEqual([
      "Stk",
      "Stk",
      "pauschal",
      "pauschal",
      "lfm",
      "lfm/Wo",
      "m²/Wo",
      "lfm",
      "Seiten",
      null,
    ]);
  });
});
