import { MigrationInterface, QueryRunner } from "typeorm";

export class CreditNoteInvoiceReferences1786000000000 implements MigrationInterface {
  name = "CreditNoteInvoiceReferences1786000000000";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "credit_note_document" ADD COLUMN "invoice_references" text`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "credit_note_document" DROP COLUMN "invoice_references"`);
  }
}
