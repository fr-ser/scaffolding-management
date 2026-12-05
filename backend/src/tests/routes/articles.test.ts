import { mkdtempSync } from "node:fs";
import { rm } from "node:fs/promises";
import { Server } from "node:http";
import os from "node:os";
import path from "node:path";

import { DataSource } from "typeorm";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { closeDatabase, initializeAppDataSource } from "@/db";
import { Article } from "@/db/entities/article";
import { ArticleKind } from "@/global/types/appTypes";
import { ErrorCode } from "@/global/types/backendTypes";
import { getApp } from "@/main";
import { getRequest } from "@/tests/api-utils";

const article = {
  kind: ArticleKind.item,
  title: "Scaffolding",
  description: "Per week",
  unit: "Stk",
  price: 10,
};

describe("Articles routes", () => {
  let server: Server;
  let appDataSource: DataSource;
  const temporaryDirectory = mkdtempSync(path.join(os.tmpdir(), "test-"));

  beforeAll(async () => {
    appDataSource = await initializeAppDataSource(path.join(temporaryDirectory, "test.db"));
    await appDataSource.runMigrations({ transaction: "all" });
    server = await new Promise((resolve) => {
      const server = getApp().listen(0, () => resolve(server));
    });
  });

  afterAll(async () => {
    server.close();
    await closeDatabase();
    await rm(temporaryDirectory, { recursive: true });
  });

  async function send(url: string, method: string, body: Record<string, unknown>) {
    const response = await fetch(getRequest(server, url, { method, body }));
    return { status: response.status, body: await response.json() };
  }

  test("creates an article", async () => {
    const response = await send("api/articles", "POST", article);
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject(article);
  });

  test.each([
    ["a missing title", { ...article, title: undefined }],
    ["a missing kind", { ...article, kind: undefined }],
    ["an unknown kind", { ...article, kind: "Service" }],
    ["a price as text", { ...article, price: "10" }],
    ["an unknown field", { ...article, amount: 1 }],
  ])("rejects articles with %s", async (_, body) => {
    const create = await send("api/articles", "POST", body);
    expect(create.status).toBe(400);
    expect(create.body.error.code).toBe(ErrorCode.INVALID_PAYLOAD);
  });

  test("validates article updates and ignores server-managed fields", async () => {
    await appDataSource.manager.insert(Article, { id: "Art500", ...article });
    const stored = await appDataSource.manager.findOneByOrFail(Article, { id: "Art500" });

    for (const body of [{ title: null }, { price: "10" }, { unknown: true }]) {
      const invalid = await send("api/articles/Art500", "PATCH", body);
      expect(invalid.status).toBe(400);
      expect(invalid.body.error.code).toBe(ErrorCode.INVALID_PAYLOAD);
    }

    const valid = await send("api/articles/Art500", "PATCH", {
      ...stored,
      id: "Art501",
      title: "Changed",
    });
    expect(valid.status).toBe(200);
    expect(valid.body).toMatchObject({ id: "Art500", title: "Changed" });
    expect(await appDataSource.manager.findOneBy(Article, { id: "Art501" })).toBeNull();
  });

  test("validates the list query", async () => {
    const page = await fetch(getRequest(server, "api/articles", { params: { take: "1" } }));
    expect(page.status).toBe(200);
    expect((await page.json()).data).toHaveLength(1);

    const invalid = await fetch(getRequest(server, "api/articles", { params: { take: "0" } }));
    expect(invalid.status).toBe(400);
    expect((await invalid.json()).error.code).toBe(ErrorCode.INVALID_PAYLOAD);
  });
});
