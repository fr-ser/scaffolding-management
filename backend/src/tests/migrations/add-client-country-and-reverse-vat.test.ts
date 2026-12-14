import { describe, expect, test } from "vitest";

import { AddClientCountryAndReverseVat1785000000000 } from "@/migrations/1785000000000-add-client-country-and-reverse-vat";
import { useMigratedDatabase } from "@/tests/db";

type TableInfoRow = {
  cid: number;
  name: string;
  type: string;
  notnull: number;
  dflt_value: string | null;
  pk: number;
};

describe("add client country and reverse vat migration", () => {
  const database = useMigratedDatabase(AddClientCountryAndReverseVat1785000000000);

  test("adds country, reverse_vat and vat_id to client table with defaults", async () => {
    const tableInfo = (await database.dataSource.query(
      `PRAGMA table_info("client")`,
    )) as TableInfoRow[];

    const countryCol = tableInfo.find((col) => col.name === "country");
    const reverseVatCol = tableInfo.find((col) => col.name === "reverse_vat");
    const vatIdCol = tableInfo.find((col) => col.name === "vat_id");

    expect(countryCol).toBeDefined();
    expect(countryCol?.dflt_value).toBe("'DE'");
    expect(countryCol?.notnull).toBe(1);

    expect(reverseVatCol).toBeDefined();
    expect(reverseVatCol?.dflt_value).toBe("0");
    expect(reverseVatCol?.notnull).toBe(1);

    expect(vatIdCol).toBeDefined();
    expect(vatIdCol?.notnull).toBe(0);
  });

  test("adds client_country, client_reverse_vat and client_vat_id to document tables with defaults", async () => {
    const documentTables = [
      "invoice_document",
      "offer_document",
      "credit_note_document",
      "overdue_notice_document",
    ];

    for (const table of documentTables) {
      const tableInfo = (await database.dataSource.query(
        `PRAGMA table_info("${table}")`,
      )) as TableInfoRow[];

      const countryCol = tableInfo.find((col) => col.name === "client_country");
      const reverseVatCol = tableInfo.find((col) => col.name === "client_reverse_vat");
      const vatIdCol = tableInfo.find((col) => col.name === "client_vat_id");

      expect(countryCol).toBeDefined();
      expect(countryCol?.dflt_value).toBe("'DE'");
      expect(countryCol?.notnull).toBe(1);

      expect(reverseVatCol).toBeDefined();
      expect(reverseVatCol?.dflt_value).toBe("0");
      expect(reverseVatCol?.notnull).toBe(1);
      expect(tableInfo.find((col) => col.name === "reverse_vat")).toBeUndefined();

      expect(vatIdCol).toBeDefined();
      expect(vatIdCol?.notnull).toBe(0);
    }
  });

  test("down migration drops added columns", async () => {
    const migration = new AddClientCountryAndReverseVat1785000000000();
    const queryRunner = database.dataSource.createQueryRunner();
    await queryRunner.startTransaction();
    try {
      await migration.down(queryRunner);
      await queryRunner.commitTransaction();
    } catch (error) {
      await queryRunner.rollbackTransaction();
      throw error;
    } finally {
      await queryRunner.release();
    }

    const tableInfo = (await database.dataSource.query(
      `PRAGMA table_info("client")`,
    )) as TableInfoRow[];

    expect(tableInfo.find((col) => col.name === "country")).toBeUndefined();
    expect(tableInfo.find((col) => col.name === "reverse_vat")).toBeUndefined();
    expect(tableInfo.find((col) => col.name === "vat_id")).toBeUndefined();
    const tables = [
      "invoice_document",
      "offer_document",
      "credit_note_document",
      "overdue_notice_document",
    ];
    for (const table of tables) {
      const columns = (await database.dataSource.query(
        `PRAGMA table_info("${table}")`,
      )) as TableInfoRow[];
      expect(columns.find((col) => col.name === "client_country")).toBeUndefined();
      expect(columns.find((col) => col.name === "client_reverse_vat")).toBeUndefined();
      expect(columns.find((col) => col.name === "client_vat_id")).toBeUndefined();
    }
  });
});
