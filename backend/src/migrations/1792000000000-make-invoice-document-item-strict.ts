import { MigrationInterface, QueryRunner } from "typeorm";

const COLUMNS = `"id", "kind", "title", "description", "unit", "price", "amount", "invoice_document_id"`;

/**
 * The init migration created invoice_document_item without STRICT, unlike all other tables.
 * SQLite cannot make a table STRICT in place, so this rebuilds it.
 * Copying fails if a stored value does not match its column type.
 */
export class MakeInvoiceDocumentItemStrict1792000000000 implements MigrationInterface {
  name = "MakeInvoiceDocumentItemStrict1792000000000";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await rebuildTable(queryRunner, "STRICT");
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await rebuildTable(queryRunner, "");
  }
}

/** No table references invoice_document_item, so the foreign keys can stay on. */
async function rebuildTable(queryRunner: QueryRunner, tableOptions: string) {
  await queryRunner.query(`
    CREATE TABLE "invoice_document_item_new" (
      "id" integer PRIMARY KEY AUTOINCREMENT NOT NULL,
      "kind" text NOT NULL,
      "title" text NOT NULL,
      "description" text NOT NULL,
      "unit" text,
      "price" REAL,
      "amount" REAL,
      "invoice_document_id" text NOT NULL,
      CONSTRAINT "FK_invoice_document_id" FOREIGN KEY ("invoice_document_id") REFERENCES "invoice_document" ("id") ON DELETE CASCADE ON UPDATE NO ACTION
    ) ${tableOptions}
  `);
  await queryRunner.query(`
    INSERT INTO "invoice_document_item_new" (${COLUMNS})
    SELECT ${COLUMNS} FROM "invoice_document_item"
  `);
  // Keep the AUTOINCREMENT counter, so the ids of deleted items are not reused.
  await queryRunner.query(
    `DELETE FROM "sqlite_sequence" WHERE "name" = 'invoice_document_item_new'`,
  );
  await queryRunner.query(`
    INSERT INTO "sqlite_sequence" ("name", "seq")
    SELECT 'invoice_document_item_new', "seq" FROM "sqlite_sequence"
    WHERE "name" = 'invoice_document_item'
  `);
  await queryRunner.query(`DROP TABLE "invoice_document_item"`);
  await queryRunner.query(
    `ALTER TABLE "invoice_document_item_new" RENAME TO "invoice_document_item"`,
  );
}
