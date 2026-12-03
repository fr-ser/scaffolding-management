import { MigrationInterface, QueryRunner } from "typeorm";

type TableInfoRow = { name: string; type: string; notnull: number };

const WHITESPACE = "' ' || char(9) || char(10) || char(13)";

/**
 * Stored strings must never be blank (empty or whitespace-only).
 * Nullable text columns holding blank values are set to NULL.
 */
export class ReplaceBlankStringsWithNull1788000000000 implements MigrationInterface {
  name = "ReplaceBlankStringsWithNull1788000000000";

  public async up(queryRunner: QueryRunner): Promise<void> {
    const tables = (await queryRunner.query(
      `SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'`,
    )) as { name: string }[];

    for (const { name: table } of tables) {
      const columns = (await queryRunner.query(`PRAGMA table_info("${table}")`)) as TableInfoRow[];
      for (const column of columns) {
        if (column.notnull || column.type.toLowerCase() !== "text") continue;
        await queryRunner.query(
          `UPDATE "${table}" SET "${column.name}" = NULL ` +
            `WHERE typeof("${column.name}") = 'text' AND trim("${column.name}", ${WHITESPACE}) = ''`,
        );
      }
    }
  }

  public async down(): Promise<void> {
    // The original blank values are not recoverable and carry no information.
  }
}
