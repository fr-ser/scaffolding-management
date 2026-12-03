import { MigrationInterface, QueryRunner } from "typeorm";

// Dates were picked in German browsers, so timestamps refer to German local time.
const BUSINESS_TIME_ZONE = "Europe/Berlin";

const DATE_COLUMNS: Record<string, string[]> = {
  client: ["birthday"],
  offer: ["offer_date", "offer_valid_until"],
  offer_document: ["creation_date", "offer_date", "offer_valid_until"],
  invoice: ["invoice_date", "payment_target"],
  invoice_document: ["creation_date", "invoice_date", "payment_target"],
  overdue_notice: ["notice_date", "payments_until", "payment_target"],
  overdue_notice_document: ["creation_date", "notice_date", "payments_until", "payment_target"],
  credit_note: ["credit_date"],
  credit_note_document: ["creation_date", "credit_date"],
};

const SERVICE_DATES_TABLES = ["invoice", "invoice_document"];

function toCalendarDate(value: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;

  const instant = new Date(value);
  if (!/^\d{4}-\d{2}-\d{2}T/.test(value) || Number.isNaN(instant.getTime())) {
    throw new Error(`Cannot convert "${value}" to a calendar date.`);
  }
  // The "en-CA" locale formats dates as YYYY-MM-DD
  return new Intl.DateTimeFormat("en-CA", { timeZone: BUSINESS_TIME_ZONE }).format(instant);
}

/**
 * Business dates were stored either as calendar dates ("2026-12-03") or as UTC timestamps
 * ("2026-12-02T23:00:00.000Z"). All of them become calendar dates in German local time.
 * Additionally, "offered_at" is renamed to "offer_date" as the "_at" suffix is reserved for
 * timestamps (created_at, updated_at).
 */
export class HarmonizeDates1789000000000 implements MigrationInterface {
  name = "HarmonizeDates1789000000000";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "offer" RENAME COLUMN "offered_at" TO "offer_date"`);
    await queryRunner.query(
      `ALTER TABLE "offer_document" RENAME COLUMN "offered_at" TO "offer_date"`,
    );

    for (const [table, columns] of Object.entries(DATE_COLUMNS)) {
      for (const column of columns) {
        const rows = (await queryRunner.query(
          `SELECT rowid AS row_id, "${column}" AS value FROM "${table}" WHERE "${column}" GLOB '*T*'`,
        )) as { row_id: number; value: string }[];
        for (const row of rows) {
          await queryRunner.query(`UPDATE "${table}" SET "${column}" = ? WHERE rowid = ?`, [
            toCalendarDate(row.value),
            row.row_id,
          ]);
        }
      }
    }

    for (const table of SERVICE_DATES_TABLES) {
      const rows = (await queryRunner.query(
        `SELECT rowid AS row_id, "service_dates" AS value FROM "${table}" WHERE "service_dates" GLOB '*T*'`,
      )) as { row_id: number; value: string }[];
      for (const row of rows) {
        const serviceDates = (JSON.parse(row.value) as string[]).map(toCalendarDate);
        await queryRunner.query(`UPDATE "${table}" SET "service_dates" = ? WHERE rowid = ?`, [
          JSON.stringify(serviceDates),
          row.row_id,
        ]);
      }
    }

    const creditNoteDocuments = (await queryRunner.query(
      `SELECT rowid AS row_id, "invoice_references" AS value FROM "credit_note_document" ` +
        `WHERE "invoice_references" GLOB '*T*'`,
    )) as { row_id: number; value: string }[];
    for (const row of creditNoteDocuments) {
      const references = (
        JSON.parse(row.value) as { invoice_document_id: string; invoice_date: string }[]
      ).map((reference) => ({
        ...reference,
        invoice_date: toCalendarDate(reference.invoice_date),
      }));
      await queryRunner.query(
        `UPDATE "credit_note_document" SET "invoice_references" = ? WHERE rowid = ?`,
        [JSON.stringify(references), row.row_id],
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // The calendar dates remain valid values, so only the column rename is reverted.
    await queryRunner.query(
      `ALTER TABLE "offer_document" RENAME COLUMN "offer_date" TO "offered_at"`,
    );
    await queryRunner.query(`ALTER TABLE "offer" RENAME COLUMN "offer_date" TO "offered_at"`);
  }
}
