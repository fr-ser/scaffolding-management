import path from "node:path";

import { DataSource } from "typeorm";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { getDataSourceConfig } from "@/db/dataSource";
import { loadMigrations, useTemporaryDirectory } from "@/tests/db";

/** Tables that are not entities. */
const INTERNAL_TABLES = ["migrations", "sqlite_sequence", "typeorm_metadata"];

interface TableSchema {
  columns: string[];
  foreignKeys: string[];
  indexes: string[];
}

/**
 * The tables of a database with their columns, foreign keys and indexes, without the names of
 * constraints and indexes: the migrations name them by hand and TypeORM generates other names.
 */
async function readSchema(dataSource: DataSource): Promise<Record<string, TableSchema>> {
  const tables: { name: string }[] = await dataSource.query(
    `SELECT "name" FROM "sqlite_master" WHERE "type" = 'table' ORDER BY "name"`,
  );
  const schema: Record<string, TableSchema> = {};

  for (const { name } of tables.filter((table) => !INTERNAL_TABLES.includes(table.name))) {
    const columns = await dataSource.query(`PRAGMA table_info("${name}")`);
    const foreignKeys = await dataSource.query(`PRAGMA foreign_key_list("${name}")`);
    const indexes = await dataSource.query(`PRAGMA index_list("${name}")`);

    const foreignKeysById = new Map<number, { from: string[]; to: string[]; rest: string }>();
    for (const key of foreignKeys) {
      const entry = foreignKeysById.get(key.id) ?? {
        from: [],
        to: [],
        rest: `${key.table} ON DELETE ${key.on_delete} ON UPDATE ${key.on_update}`,
      };
      entry.from.push(key.from);
      entry.to.push(key.to);
      foreignKeysById.set(key.id, entry);
    }

    const indexDescriptions: string[] = [];
    for (const index of indexes) {
      const indexColumns = await dataSource.query(`PRAGMA index_info("${index.name}")`);
      const columnNames = indexColumns.map((column: { name: string }) => column.name).join(", ");
      const kind = index.unique ? "UNIQUE " : "";
      indexDescriptions.push(`${kind}(${columnNames})${index.partial ? " partial" : ""}`);
    }

    schema[name] = {
      columns: columns
        .map(
          (column: {
            name: string;
            type: string;
            notnull: number;
            dflt_value: string | null;
            pk: number;
          }) =>
            [
              column.name,
              normalizeType(column.type),
              column.notnull ? "NOT NULL" : "NULL",
              `DEFAULT ${column.dflt_value}`,
              `PK ${column.pk}`,
            ].join(" "),
        )
        .sort(),
      foreignKeys: [...foreignKeysById.values()]
        .map((key) => `(${key.from.join(", ")}) -> ${key.rest} (${key.to.join(", ")})`)
        .sort(),
      indexes: indexDescriptions.sort(),
    };
  }

  return schema;
}

/**
 * STRICT tables only accept INTEGER for the boolean columns that TypeORM declares as "boolean".
 * Both store 0 and 1.
 */
function normalizeType(type: string): string {
  const upperCaseType = type.toUpperCase();
  return ["BOOLEAN", "INT"].includes(upperCaseType) ? "INTEGER" : upperCaseType;
}

describe("entities and migrations", () => {
  const directory = useTemporaryDirectory();
  let migrated: DataSource;
  let synchronized: DataSource;

  beforeAll(async () => {
    migrated = new DataSource({
      ...getDataSourceConfig(path.join(directory.path, "migrated.db")),
      migrations: await loadMigrations(),
    });
    await migrated.initialize();
    await migrated.runMigrations({ transaction: "all" });

    synchronized = new DataSource({
      ...getDataSourceConfig(path.join(directory.path, "synchronized.db")),
      migrations: [],
      synchronize: true,
    });
    await synchronized.initialize();
  });

  afterAll(async () => {
    await migrated?.destroy();
    await synchronized?.destroy();
  });

  test("the migrations create the schema that the entities describe", async () => {
    expect(await readSchema(migrated)).toEqual(await readSchema(synchronized));
  });

  test("the migrations create STRICT tables", async () => {
    const tables: { name: string; sql: string }[] = await migrated.query(
      `SELECT "name", "sql" FROM "sqlite_master" WHERE "type" = 'table' ORDER BY "name"`,
    );
    const nonStrictTables = tables
      .filter((table) => !INTERNAL_TABLES.includes(table.name))
      .filter((table) => !/\)\s*STRICT\s*$/i.test(table.sql))
      .map((table) => table.name);

    expect(nonStrictTables).toEqual([]);
  });

  test("the migrations keep an updated_at trigger on every table with timestamps", async () => {
    const tables: { name: string }[] = await migrated.query(
      `SELECT "name" FROM "sqlite_master" WHERE "type" = 'table' AND "sql" LIKE '%"updated_at"%'`,
    );
    const triggers: { name: string }[] = await migrated.query(
      `SELECT "name" FROM "sqlite_master" WHERE "type" = 'trigger'`,
    );
    const triggerNames = triggers.map((trigger) => trigger.name);

    expect(tables.length).toBeGreaterThan(0);
    expect(
      tables
        .map((table) => table.name)
        .filter((name) => !triggerNames.includes(`${name}_update_updated_at`)),
    ).toEqual([]);
  });
});
