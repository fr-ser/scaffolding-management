import { beforeAll, describe, expect, test } from "vitest";

import { DIAGNOSTICS_USER, SYSADMIN_USER, USER_ADMIN_NAME, USER_EMPLOYEE_NAME } from "@/config";
import { Client } from "@/db/entities/client";
import { ErrorCode } from "@/global/types/backendTypes";
import { MAX_SQL_ROWS } from "@/helpers/sqlQuery";
import { apiError, getBaseUrl, useTestApp } from "@/tests/api-utils";
import { getClient } from "@/tests/factories";

describe("SQL route", () => {
  const app = useTestApp();
  let client: Client;

  // configured in .env.development
  const runSql = (sql: unknown, userName = SYSADMIN_USER!.name) =>
    app.send("api/sql", { method: "POST", body: { sql }, userName });

  async function expectRejected(sql: unknown, code = ErrorCode.INVALID_SQL) {
    const response = await runSql(sql);
    expect(response, String(sql)).toMatchObject(apiError(code));
    return response.body.error.detail as string;
  }

  beforeAll(async () => {
    client = await app.dataSource
      .getRepository(Client)
      .save(getClient({ first_name: "Original", last_name: "Client" }));
  });

  test("requires a login", async () => {
    const response = await fetch(`${getBaseUrl(app.server)}/api/sql`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sql: "SELECT 1" }),
    });
    expect(response.status).toBe(401);
  });

  test("is allowed only for the system administrator and the diagnostics user", async () => {
    for (const userName of [SYSADMIN_USER!.name, DIAGNOSTICS_USER!.name]) {
      expect((await runSql("SELECT 1", userName)).status, userName).toBe(200);
    }
    for (const userName of [USER_ADMIN_NAME, USER_EMPLOYEE_NAME]) {
      expect((await runSql("SELECT 1", userName)).status, userName).toBe(403);
    }
  });

  test("returns the columns and rows of a table", async () => {
    const response = await runSql(
      `SELECT id, first_name, last_name FROM client WHERE id = '${client.id}'`,
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.body).toEqual({
      columns: ["id", "first_name", "last_name"],
      rows: [[client.id, "Original", "Client"]],
      truncated: false,
    });
  });

  test("describes blobs and keeps nulls", async () => {
    const response = await runSql("SELECT X'010203' AS data, NULL AS empty, 1.5 AS number");
    expect(response.body).toEqual({
      columns: ["data", "empty", "number"],
      rows: [["<blob: 3 bytes>", null, 1.5]],
      truncated: false,
    });
  });

  test("returns at most the row limit", async () => {
    const sql = (count: number) =>
      `WITH RECURSIVE numbers(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM numbers WHERE n < ${count})
       SELECT n FROM numbers`;

    const limited = (await runSql(sql(MAX_SQL_ROWS + 5))).body;
    expect(limited.truncated).toBe(true);
    expect(limited.rows).toHaveLength(MAX_SQL_ROWS);
    expect(limited.rows.at(-1)).toEqual([MAX_SQL_ROWS]);

    const complete = (await runSql(sql(MAX_SQL_ROWS))).body;
    expect(complete.truncated).toBe(false);
    expect(complete.rows).toHaveLength(MAX_SQL_ROWS);
  });

  test("cannot change data", async () => {
    for (const sql of [
      "UPDATE client SET first_name = 'Changed'",
      "DELETE FROM client",
      "CREATE TABLE intruder (id INTEGER)",
      "DELETE FROM client RETURNING id",
      "UPDATE client SET first_name = 'Changed' RETURNING first_name",
    ]) {
      await expectRejected(sql);
    }

    expect(await app.dataSource.getRepository(Client).count()).toBe(1);
    expect(
      (await app.dataSource.getRepository(Client).findOneBy({ id: client.id }))?.first_name,
    ).toBe("Original");
    const tables = await app.dataSource.query(
      "SELECT name FROM sqlite_master WHERE name = 'intruder'",
    );
    expect(tables).toEqual([]);
  });

  test("names the problem of a statement that returns no rows", async () => {
    expect(await expectRejected("CREATE TABLE intruder (id INTEGER)")).toBe(
      "Only statements that return rows are allowed (e.g. SELECT)",
    );
    // writes that return rows fail in SQLite's read-only mode
    expect(await expectRejected("DELETE FROM client RETURNING id")).toMatch(/readonly/);
  });

  test("rejects invalid, multiple and empty statements", async () => {
    expect(await expectRejected("SELEKT 1")).toMatch(/syntax error/);
    expect(await expectRejected("SELECT * FROM missing_table")).toMatch(/no such table/);
    expect(await expectRejected("SELECT 1; SELECT 2")).toMatch(/more than one statement/);
    await expectRejected("", ErrorCode.BLANK_STRING);
    await expectRejected("   ", ErrorCode.BLANK_STRING);
    await expectRejected(undefined, ErrorCode.INVALID_PAYLOAD);
  });
});
