import { MigrationInterface, QueryRunner } from "typeorm";

/** Timestamps above this are milliseconds: as seconds they would lie after the year 5000. */
const MILLISECONDS_THRESHOLD = 1e11;

/**
 * The frontend used to send `Date.now()` as the timestamps of a new article and the backend
 * stored them, so articles created in the app have their timestamps in milliseconds.
 * The trigger is dropped meanwhile, so the fix does not set `updated_at` to now.
 */
export class FixArticleMillisecondTimestamps1793000000000 implements MigrationInterface {
  name = "FixArticleMillisecondTimestamps1793000000000";

  public async up(queryRunner: QueryRunner): Promise<void> {
    const [trigger] = (await queryRunner.query(
      `SELECT "sql" FROM "sqlite_master" WHERE "type" = 'trigger' AND "name" = 'article_update_updated_at'`,
    )) as { sql: string }[];
    await queryRunner.query(`DROP TRIGGER "article_update_updated_at"`);

    for (const column of ["created_at", "updated_at"]) {
      await queryRunner.query(
        `UPDATE "article" SET "${column}" = "${column}" / 1000 WHERE "${column}" > ?`,
        [MILLISECONDS_THRESHOLD],
      );
    }

    await queryRunner.query(trigger.sql);
  }

  public async down(): Promise<void> {
    // Timestamps in seconds are the only valid ones.
  }
}
