import { mkdtempSync } from "node:fs";
import { rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { DataSource } from "typeorm";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { getDataSourceConfig } from "@/db/dataSource";
import { Init1725292732890 } from "@/migrations/1725292732890-init";
import { AddCreditNote1742036000000 } from "@/migrations/1742036000000-add-credit-note";
import { AllowMultipleOffersPerOrder1760000000000 } from "@/migrations/1760000000000-allow-multiple-offers-per-order";
import { EnforceSingleDocumentPerInvoiceNotice1780420000000 } from "@/migrations/1780420000000-enforce-single-document-per-invoice-notice";
import { AddClientCountryAndReverseVat1785000000000 } from "@/migrations/1785000000000-add-client-country-and-reverse-vat";
import { CreditNoteInvoiceReferences1786000000000 } from "@/migrations/1786000000000-credit-note-invoice-references";
import { AddCreditNoteDocumentOrderIdIndex1787000000000 } from "@/migrations/1787000000000-add-credit-note-document-order-id-index";
import { ReplaceBlankStringsWithNull1788000000000 } from "@/migrations/1788000000000-replace-blank-strings-with-null";
import { HarmonizeDates1789000000000 } from "@/migrations/1789000000000-harmonize-dates";

describe("harmonize dates migration", () => {
  const temporaryDirectory = mkdtempSync(path.join(os.tmpdir(), "test-"));
  let dataSource: DataSource;

  beforeAll(async () => {
    dataSource = new DataSource({
      ...getDataSourceConfig(path.join(temporaryDirectory, "test.db")),
      migrations: [
        Init1725292732890,
        AddCreditNote1742036000000,
        AllowMultipleOffersPerOrder1760000000000,
        EnforceSingleDocumentPerInvoiceNotice1780420000000,
        AddClientCountryAndReverseVat1785000000000,
        CreditNoteInvoiceReferences1786000000000,
        AddCreditNoteDocumentOrderIdIndex1787000000000,
        ReplaceBlankStringsWithNull1788000000000,
      ],
    });
    await dataSource.initialize();
    await dataSource.runMigrations({ transaction: "all" });
  });

  afterAll(async () => {
    await dataSource.destroy();
    await rm(temporaryDirectory, { recursive: true });
  });

  test("converts timestamps to German calendar dates and renames offered_at", async () => {
    await dataSource.query(
      `INSERT INTO "client" ("id", "birthday") VALUES ('K1', '1985-03-07T23:00:00.000Z'), ('K2', NULL)`,
    );
    await dataSource.query(
      `INSERT INTO "order" ("id", "client_id", "title", "status", "can_have_cash_discount") ` +
        `VALUES ('A1', 'K1', 'Title', 'Angebot', 0)`,
    );
    // Summer time (UTC+2), winter time (UTC+1), a time during the day and a plain date
    await dataSource.query(
      `INSERT INTO "offer" ("order_id", "status", "offered_at", "offer_valid_until") ` +
        `VALUES ('A1', '-', '2026-06-30T22:00:00.000Z', '2026-12-16T07:32:15.967Z'), ` +
        `('A1', '-', '2026-01-01', '1992-12-12T00:00:00.000Z')`,
    );
    await dataSource.query(
      `INSERT INTO "invoice" ("order_id", "service_dates", "invoice_date", "payment_target", "status") ` +
        `VALUES ('A1', '["2025-02-27T23:00:00.000Z","2025-03-01"]', '2025-02-27T23:00:00.000Z', ` +
        `'2025-03-07', '-')`,
    );
    await dataSource.query(
      `INSERT INTO "credit_note" ("order_id", "credit_date", "status") ` +
        `VALUES ('A1', '2026-03-23T14:23:23.816Z', '-')`,
    );
    await dataSource.query(
      `INSERT INTO "credit_note_document" ("id", "creation_date", "order_id", "client_id", ` +
        `"order_title", "credit_note_id", "credit_date", "invoice_references") ` +
        `VALUES ('G1', '2026-03-23', 'A1', 'K1', 'Title', 1, '2026-03-23T14:23:23.816Z', ` +
        `'[{"invoice_document_id":"R1","invoice_date":"2025-10-25T22:00:00.000Z"}]')`,
    );

    const queryRunner = dataSource.createQueryRunner();
    await new HarmonizeDates1789000000000().up(queryRunner);
    await queryRunner.release();

    expect(await dataSource.query(`SELECT "birthday" FROM "client" ORDER BY "id"`)).toEqual([
      { birthday: "1985-03-08" },
      { birthday: null },
    ]);
    expect(
      await dataSource.query(`SELECT "offer_date", "offer_valid_until" FROM "offer" ORDER BY "id"`),
    ).toEqual([
      { offer_date: "2026-07-01", offer_valid_until: "2026-12-16" },
      { offer_date: "2026-01-01", offer_valid_until: "1992-12-12" },
    ]);
    expect(
      await dataSource.query(
        `SELECT "service_dates", "invoice_date", "payment_target" FROM "invoice"`,
      ),
    ).toEqual([
      {
        service_dates: '["2025-02-28","2025-03-01"]',
        invoice_date: "2025-02-28",
        payment_target: "2025-03-07",
      },
    ]);
    expect(await dataSource.query(`SELECT "credit_date" FROM "credit_note"`)).toEqual([
      { credit_date: "2026-03-23" },
    ]);
    expect(
      await dataSource.query(
        `SELECT "credit_date", "invoice_references" FROM "credit_note_document"`,
      ),
    ).toEqual([
      {
        credit_date: "2026-03-23",
        invoice_references: '[{"invoice_document_id":"R1","invoice_date":"2025-10-26"}]',
      },
    ]);
  });
});
