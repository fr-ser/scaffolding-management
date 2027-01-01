import Database from "better-sqlite3";

import { getAppDataSource } from "@/db";
import { ErrorCode, SqlQueryResult } from "@/global/types/backendTypes";
import { ApiError } from "@/helpers/apiErrors";

/** Rows beyond this limit are left out of the result, which is then marked as truncated. */
export const MAX_SQL_ROWS = 1000;

function formatValue(value: unknown): unknown {
  return Buffer.isBuffer(value) ? `<blob: ${value.length} bytes>` : value;
}

function toApiError(error: unknown): unknown {
  // SqliteError as a property of the default export: the named import breaks under ESM in vitest
  if (error instanceof Database.SqliteError || error instanceof RangeError) {
    return new ApiError(ErrorCode.INVALID_SQL, 400, error.message);
  }
  return error;
}

/**
 * Runs one SQL statement that returns rows on a separate, read-only connection.
 * The safety comes from SQLite's read-only mode, not from parsing the SQL:
 * any statement that would write fails, including `DELETE ... RETURNING`.
 * There is no timeout, so a slow query blocks the server until it finishes.
 */
export function queryAppDatabase(sql: string): SqlQueryResult {
  // the file of the app's own connection, which tests point to a temporary database
  const databasePath = getAppDataSource().options.database as string;
  const db = new Database(databasePath, { readonly: true, fileMustExist: true });
  try {
    let statement: Database.Statement<unknown[], unknown[]>;
    try {
      // prepare rejects more than one statement
      statement = db.prepare<unknown[], unknown[]>(sql);
    } catch (error) {
      throw toApiError(error);
    }
    if (!statement.reader) {
      throw new ApiError(
        ErrorCode.INVALID_SQL,
        400,
        "Only statements that return rows are allowed (e.g. SELECT)",
      );
    }
    statement.raw(true);
    const columns = statement.columns().map((column) => column.name);

    const rows: unknown[][] = [];
    let truncated = false;
    try {
      for (const row of statement.iterate()) {
        if (rows.length === MAX_SQL_ROWS) {
          // leaving the loop resets the statement
          truncated = true;
          break;
        }
        rows.push(row.map(formatValue));
      }
    } catch (error) {
      throw toApiError(error);
    }
    return { columns, rows, truncated };
  } finally {
    db.close();
  }
}
