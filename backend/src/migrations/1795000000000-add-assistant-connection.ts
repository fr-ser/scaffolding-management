import { MigrationInterface, QueryRunner } from "typeorm";

/** One row per AI assistant that a user connected over MCP, with the hashes of its refresh tokens. */
export class AddAssistantConnection1795000000000 implements MigrationInterface {
  name = "AddAssistantConnection1795000000000";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "assistant_connection" (
        "id" text PRIMARY KEY NOT NULL,
        "created_at" real NOT NULL DEFAULT (unixepoch('subsec')),
        "updated_at" real NOT NULL DEFAULT (unixepoch('subsec')),
        "user_name" text NOT NULL,
        "client_id" text NOT NULL,
        "client_name" text NOT NULL,
        "credentials_hash" text NOT NULL,
        "refresh_token_hash" text NOT NULL,
        "previous_refresh_token_hash" text,
        "last_refresh" real NOT NULL,
        "last_use" real NOT NULL,
        "valid_until" real NOT NULL
      ) STRICT
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX "IDX_assistant_connection_refresh_token_hash_unique"
      ON "assistant_connection" ("refresh_token_hash")
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX "IDX_assistant_connection_previous_refresh_token_hash_unique"
      ON "assistant_connection" ("previous_refresh_token_hash")
    `);
    await queryRunner.query(`
      CREATE TRIGGER assistant_connection_update_updated_at
      AFTER UPDATE ON assistant_connection FOR EACH ROW
      BEGIN
        UPDATE assistant_connection SET updated_at = unixepoch('subsec')
        WHERE rowid = OLD.rowid;
      END;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "assistant_connection"`);
  }
}
