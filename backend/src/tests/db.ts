import { mkdtemp, readdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { DataSource, MigrationInterface } from "typeorm";
import { afterAll, beforeAll } from "vitest";

import { closeDatabase, initializeAppDataSource } from "@/db";
import { getDataSourceConfig } from "@/db/dataSource";

type Migration = new () => MigrationInterface;

/**
 * The migrations of the source code in the order of their timestamps.
 * The app loads them from the build, which a single test file run would not update.
 */
export async function loadMigrations(): Promise<Migration[]> {
  const directory = path.join(__dirname, "../migrations");
  const files = (await readdir(directory)).sort();
  const modules = await Promise.all(files.map((file) => import(path.join(directory, file))));
  return modules.flatMap((module) => Object.values<Migration>(module));
}

/** Creates a temporary directory before all tests and removes it after them. */
export function useTemporaryDirectory(): { path: string } {
  const directory = { path: "" };
  beforeAll(async () => {
    directory.path = await mkdtemp(path.join(os.tmpdir(), "test-"));
  });
  afterAll(() => rm(directory.path, { recursive: true }));
  return directory;
}

/**
 * Registers hooks for the app's database in a temporary directory with all migrations.
 * The data source is set in `beforeAll`.
 */
export function useTestDatabase(): { dataSource: DataSource } {
  const directory = useTemporaryDirectory();
  const database = {} as { dataSource: DataSource };

  beforeAll(async () => {
    database.dataSource = await initializeAppDataSource(path.join(directory.path, "test.db"), {
      migrations: await loadMigrations(),
    });
    await database.dataSource.runMigrations({ transaction: "all" });
  });

  afterAll(() => closeDatabase());

  return database;
}

/**
 * Registers hooks for a database with the migrations up to and including `lastMigration`,
 * to test the next migration on it. The data source is set in `beforeAll`.
 */
export function useMigratedDatabase(lastMigration: Migration): { dataSource: DataSource } {
  const directory = useTemporaryDirectory();
  const database = {} as { dataSource: DataSource };

  beforeAll(async () => {
    const migrations = await loadMigrations();
    const lastIndex = migrations.findIndex((migration) => migration.name === lastMigration.name);
    database.dataSource = new DataSource({
      ...getDataSourceConfig(path.join(directory.path, "test.db")),
      migrations: migrations.slice(0, lastIndex + 1),
    });
    await database.dataSource.initialize();
    await database.dataSource.runMigrations({ transaction: "all" });
  });

  afterAll(() => database.dataSource.destroy());

  return database;
}

export async function clearDatabase(dataSource: DataSource) {
  await dataSource.query("PRAGMA foreign_keys = OFF");
  try {
    for (const entity of dataSource.entityMetadatas) {
      await dataSource.getRepository(entity.name).clear();
    }
  } finally {
    await dataSource.query("PRAGMA foreign_keys = ON");
  }
}
