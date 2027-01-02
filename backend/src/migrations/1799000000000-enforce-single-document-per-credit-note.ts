import { MigrationInterface, QueryRunner } from "typeorm";

/** Fails if a credit note has several documents: someone must then decide which of them the client keeps. */
export class EnforceSingleDocumentPerCreditNote1799000000000 implements MigrationInterface {
  name = "EnforceSingleDocumentPerCreditNote1799000000000";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE UNIQUE INDEX "IDX_credit_note_document_credit_note_id_unique"
      ON "credit_note_document" ("credit_note_id")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "IDX_credit_note_document_credit_note_id_unique"`);
  }
}
