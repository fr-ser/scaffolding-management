import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Issuing an offer or invoice sets its status since this version (see "Statuses" in the README of the repository).
 * This does the same for those that were issued before and whose status was never set.
 */
export class SetStatusOfIssued1797000000000 implements MigrationInterface {
  name = "SetStatusOfIssued1797000000000";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE "offer" SET "status" = 'Ausgestellt'
      WHERE "status" = '-' AND "id" IN (SELECT "offer_id" FROM "offer_document")
    `);
    await queryRunner.query(`
      UPDATE "invoice" SET "status" = 'Ausstehend'
      WHERE "status" = '-' AND "id" IN (SELECT "invoice_id" FROM "invoice_document")
    `);
  }

  public async down(): Promise<void> {
    // The changed statuses cannot be told apart from those that users set.
  }
}
