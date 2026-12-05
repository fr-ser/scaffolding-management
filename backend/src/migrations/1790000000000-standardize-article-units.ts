import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Units used to be free text. Articles are copied into new line items,
 * so their legacy spellings are replaced with the standard units.
 * Line items and issued documents keep their units.
 */
const ARTICLE_UNITS: Record<string, string[]> = {
  lfm: ["m"],
  Stk: ["Stck", "St"],
  KW: ["kw"],
  pauschal: ["Pauschal", "psch", "Puschal", "Pausschal", "Paushal", "Pauchal"],
  "lfm/Wo": ["mWo", "lfmWo", "lfm/w"],
  "m²/Wo": ["m²Wo"],
  "Stk/Wo": ["Stck/W", "StWo"],
};

export class StandardizeArticleUnits1790000000000 implements MigrationInterface {
  name = "StandardizeArticleUnits1790000000000";

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const [unit, legacyUnits] of Object.entries(ARTICLE_UNITS)) {
      await queryRunner.query(
        `UPDATE "article" SET "unit" = ? WHERE "unit" IN (${legacyUnits.map(() => "?").join(", ")})`,
        [unit, ...legacyUnits],
      );
    }
  }

  public async down(): Promise<void> {
    // The legacy spellings carry no information beyond the standard unit.
  }
}
