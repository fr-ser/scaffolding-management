import { MigrationInterface, QueryRunner } from "typeorm";

/** Timestamps above this are milliseconds: as seconds they would lie after the year 5000. */
const MILLISECONDS_THRESHOLD = 1e11;

/**
 * The frontend used to send `Date.now()` as the timestamps of a new article and the backend
 * stored them, so articles created in the app have their timestamps in milliseconds.
 * The trigger sets `updated_at` of the corrected articles.
 */
export class FixArticleMillisecondTimestamps1793000000000 implements MigrationInterface {
  name = "FixArticleMillisecondTimestamps1793000000000";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `UPDATE "article" SET "created_at" = "created_at" / 1000 WHERE "created_at" > ?`,
      [MILLISECONDS_THRESHOLD],
    );
  }

  public async down(): Promise<void> {
    // Timestamps in seconds are the only valid ones.
  }
}
