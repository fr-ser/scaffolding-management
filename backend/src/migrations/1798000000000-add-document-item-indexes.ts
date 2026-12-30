import { MigrationInterface, QueryRunner } from "typeorm";

/** The document list loads the items of its documents for their amounts, which read the whole tables without these. */
export class AddDocumentItemIndexes1798000000000 implements MigrationInterface {
  name = "AddDocumentItemIndexes1798000000000";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE INDEX "IDX_invoice_document_item_invoice_document_id"
      ON "invoice_document_item" ("invoice_document_id")
    `);
    await queryRunner.query(`
      CREATE INDEX "IDX_offer_document_item_offer_document_id"
      ON "offer_document_item" ("offer_document_id")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "IDX_offer_document_item_offer_document_id"`);
    await queryRunner.query(`DROP INDEX "IDX_invoice_document_item_invoice_document_id"`);
  }
}
