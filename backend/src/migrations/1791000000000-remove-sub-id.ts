import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * The sub_id columns only linked invoices and overdue notices to their records in the old application during the data import.
 */
export class RemoveSubId1791000000000 implements MigrationInterface {
  name = "RemoveSubId1791000000000";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "invoice" DROP COLUMN "sub_id"`);
    await queryRunner.query(`ALTER TABLE "overdue_notice" DROP COLUMN "sub_id"`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // The removed values cannot be restored.
    await queryRunner.query(`ALTER TABLE "invoice" ADD COLUMN "sub_id" text`);
    await queryRunner.query(`ALTER TABLE "overdue_notice" ADD COLUMN "sub_id" text`);
  }
}
