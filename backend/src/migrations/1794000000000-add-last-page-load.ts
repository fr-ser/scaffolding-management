import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * One row per user with the device of the latest page load, shown on the debug page.
 * `created_at` is the first page load, `updated_at` the latest.
 */
export class AddLastPageLoad1794000000000 implements MigrationInterface {
  name = "AddLastPageLoad1794000000000";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "last_page_load" (
        "user_name" text PRIMARY KEY NOT NULL,
        "created_at" real NOT NULL DEFAULT (unixepoch('subsec')),
        "updated_at" real NOT NULL DEFAULT (unixepoch('subsec')),
        "device_type" text,
        "os" text,
        "browser" text,
        "screen_width" integer NOT NULL,
        "screen_height" integer NOT NULL,
        "window_width" integer NOT NULL,
        "window_height" integer NOT NULL,
        "pixel_ratio" real NOT NULL,
        "touch_points" integer NOT NULL,
        "user_agent" text
      ) STRICT
    `);
    await queryRunner.query(`
      CREATE TRIGGER last_page_load_update_updated_at
      AFTER UPDATE ON last_page_load FOR EACH ROW
      BEGIN
        UPDATE last_page_load SET updated_at = unixepoch('subsec')
        WHERE rowid = OLD.rowid;
      END;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "last_page_load"`);
  }
}
