import { mkdtempSync } from "node:fs";
import { rm } from "node:fs/promises";
import { Server } from "node:http";
import { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";

import { DataSource } from "typeorm";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { READONLY_USER, USER_ADMIN_NAME, USER_EMPLOYEE_NAME } from "@/config";
import { closeDatabase, initializeAppDataSource } from "@/db";
import { Client } from "@/db/entities/client";
import { ErrorCode, SqlQueryResult } from "@/global/types/backendTypes";
import { MAX_SQL_ROWS } from "@/helpers/sqlQuery";
import { getApp } from "@/main";
import { getRequest } from "@/tests/api-utils";
import { getClient } from "@/tests/factories";

describe("SQL route", () => {
  let server: Server;
  let dataSource: DataSource;
  let client: Client;
  const temporaryDirectory = mkdtempSync(path.join(os.tmpdir(), "sql-test-"));

  function runSql(sql: unknown, userName = USER_ADMIN_NAME) {
    return fetch(getRequest(server, "api/sql", { method: "POST", body: { sql }, userName }));
  }

  async function expectRejected(sql: unknown, code = ErrorCode.INVALID_SQL) {
    const response = await runSql(sql);
    expect(response.status, String(sql)).toBe(400);
    const body = await response.json();
    expect(body.error.code, String(sql)).toBe(code);
    return body.error.detail as string;
  }

  beforeAll(async () => {
    dataSource = await initializeAppDataSource(path.join(temporaryDirectory, "test.db"));
    await dataSource.runMigrations({ transaction: "all" });
    client = await dataSource
      .getRepository(Client)
      .save(getClient({ first_name: "Original", last_name: "Client" }));

    const app = getApp();
    server = await new Promise((resolve) => {
      const instance = app.listen(0, () => resolve(instance));
    });
  });

  afterAll(async () => {
    server.close();
    await closeDatabase();
    await rm(temporaryDirectory, { recursive: true });
  });

  test("requires a login", async () => {
    const { port } = server.address() as AddressInfo;
    const response = await fetch(`http://localhost:${port}/api/sql`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sql: "SELECT 1" }),
    });
    expect(response.status).toBe(401);
  });

  test("is allowed for the read-only user but not for users without the permission", async () => {
    expect((await runSql("SELECT 1", READONLY_USER!.name)).status).toBe(200);
    expect((await runSql("SELECT 1", USER_EMPLOYEE_NAME)).status).toBe(403);
  });

  test("returns the columns and rows of a table", async () => {
    const response = await runSql(
      `SELECT id, first_name, last_name FROM client WHERE id = '${client.id}'`,
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect((await response.json()) as SqlQueryResult).toEqual({
      columns: ["id", "first_name", "last_name"],
      rows: [[client.id, "Original", "Client"]],
      truncated: false,
    });
  });

  test("describes blobs and keeps nulls", async () => {
    const response = await runSql("SELECT X'010203' AS data, NULL AS empty, 1.5 AS number");
    expect(await response.json()).toEqual({
      columns: ["data", "empty", "number"],
      rows: [["<blob: 3 bytes>", null, 1.5]],
      truncated: false,
    });
  });

  test("returns at most the row limit", async () => {
    const sql = (count: number) =>
      `WITH RECURSIVE numbers(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM numbers WHERE n < ${count})
       SELECT n FROM numbers`;

    const limited = (await (await runSql(sql(MAX_SQL_ROWS + 5))).json()) as SqlQueryResult;
    expect(limited.truncated).toBe(true);
    expect(limited.rows).toHaveLength(MAX_SQL_ROWS);
    expect(limited.rows.at(-1)).toEqual([MAX_SQL_ROWS]);

    const complete = (await (await runSql(sql(MAX_SQL_ROWS))).json()) as SqlQueryResult;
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

    expect(await dataSource.getRepository(Client).count()).toBe(1);
    expect((await dataSource.getRepository(Client).findOneBy({ id: client.id }))?.first_name).toBe(
      "Original",
    );
    const tables = await dataSource.query("SELECT name FROM sqlite_master WHERE name = 'intruder'");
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
