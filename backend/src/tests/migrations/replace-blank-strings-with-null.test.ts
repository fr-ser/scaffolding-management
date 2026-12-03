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

describe("replace blank strings with null migration", () => {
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
      ],
    });
    await dataSource.initialize();
    await dataSource.runMigrations({ transaction: "all" });
  });

  afterAll(async () => {
    await dataSource.destroy();
    await rm(temporaryDirectory, { recursive: true });
  });

  test("sets blank values of nullable text columns to null and keeps other values", async () => {
    await dataSource.query(
      `INSERT INTO "client" ("id", "first_name", "last_name", "company_name", "city", "vat_id") ` +
        `VALUES ('K1', '', ' \t' || char(10), ' Company ', 'City', '  ')`,
    );
    await dataSource.query(
      `INSERT INTO "order" ("id", "client_id", "title", "description", "status", "can_have_cash_discount") ` +
        `VALUES ('A1', 'K1', 'Title', ' ', 'Angebot', 0)`,
    );

    const queryRunner = dataSource.createQueryRunner();
    await new ReplaceBlankStringsWithNull1788000000000().up(queryRunner);
    await queryRunner.release();

    expect(
      await dataSource.query(
        `SELECT "first_name", "last_name", "company_name", "city", "vat_id" FROM "client"`,
      ),
    ).toEqual([
      { first_name: null, last_name: null, company_name: " Company ", city: "City", vat_id: null },
    ]);
    expect(await dataSource.query(`SELECT "title", "description" FROM "order"`)).toEqual([
      { title: "Title", description: null },
    ]);
  });
});
