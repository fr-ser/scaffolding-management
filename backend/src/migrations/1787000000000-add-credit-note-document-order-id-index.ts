import { MigrationInterface, QueryRunner } from "typeorm";

export class AddCreditNoteDocumentOrderIdIndex1787000000000 implements MigrationInterface {
  name = "AddCreditNoteDocumentOrderIdIndex1787000000000";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE INDEX "IDX_credit_note_document_order_id" ON "credit_note_document" ("order_id")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_credit_note_document_order_id"`);
  }
}
