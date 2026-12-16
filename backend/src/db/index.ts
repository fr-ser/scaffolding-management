import { DataSource, DataSourceOptions } from "typeorm";

import { getDataSourceConfig } from "@/db/dataSource";
import { logInfo } from "@/helpers/logging";

let AppDataSource: DataSource;

export function getAppDataSource() {
  if (!AppDataSource) {
    throw new Error("AppDataSource is not initialized");
  }
  return AppDataSource;
}

/** `options` lets tests run the migrations of the source code instead of the build. */
export async function initializeAppDataSource(
  databasePath: string,
  options: Pick<DataSourceOptions, "migrations"> = {},
) {
  AppDataSource = new DataSource({ ...getDataSourceConfig(databasePath), ...options });
  await AppDataSource.initialize();
  await AppDataSource.createQueryRunner().query("PRAGMA foreign_keys=ON");
  const foreignKeyResult = await AppDataSource.createQueryRunner().query("PRAGMA foreign_keys");
  if (foreignKeyResult[0].foreign_keys !== 1) {
    throw new Error(`Failed to enable foreign keys. Got: ${JSON.stringify(foreignKeyResult)}`);
  }
  return AppDataSource;
}

export async function closeDatabase() {
  if (AppDataSource) {
    await AppDataSource.destroy();
    logInfo("Closed database");
  }
}
