import { MigrationInterface, QueryRunner } from "typeorm";

/** Whether an AI assistant may also change data; those connected before were only allowed to read. */
export class AddAssistantWriteAccess1796000000000 implements MigrationInterface {
  name = "AddAssistantWriteAccess1796000000000";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "assistant_connection" ADD COLUMN "can_write" integer NOT NULL DEFAULT 0
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "assistant_connection" DROP COLUMN "can_write"`);
  }
}
