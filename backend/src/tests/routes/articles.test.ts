import { describe, expect, test } from "vitest";

import { Article } from "@/db/entities/article";
import { ArticleKind } from "@/global/types/appTypes";
import { ErrorCode } from "@/global/types/backendTypes";
import { apiError, useTestApp } from "@/tests/api-utils";

const article = {
  kind: ArticleKind.item,
  title: "Scaffolding",
  description: "Per week",
  unit: "Stk",
  price: 10,
};
const invalidPayload = apiError(ErrorCode.INVALID_PAYLOAD);

describe("Articles routes", () => {
  const app = useTestApp();

  test("creates an article", async () => {
    const response = await app.send("api/articles", { method: "POST", body: article });
    expect(response).toMatchObject({ status: 200, body: article });
  });

  test.each([
    ["a missing title", { ...article, title: undefined }],
    ["a missing kind", { ...article, kind: undefined }],
    ["an unknown kind", { ...article, kind: "Service" }],
    ["a price as text", { ...article, price: "10" }],
    ["an unknown field", { ...article, amount: 1 }],
  ])("rejects articles with %s", async (_, body) => {
    expect(await app.send("api/articles", { method: "POST", body })).toMatchObject(invalidPayload);
  });

  test("validates article updates and ignores server-managed fields", async () => {
    await app.dataSource.manager.insert(Article, { id: "Art500", ...article });
    const stored = await app.dataSource.manager.findOneByOrFail(Article, { id: "Art500" });

    for (const body of [{ title: null }, { price: "10" }, { unknown: true }]) {
      const invalid = await app.send("api/articles/Art500", { method: "PATCH", body });
      expect(invalid).toMatchObject(invalidPayload);
    }

    const valid = await app.send("api/articles/Art500", {
      method: "PATCH",
      body: { ...stored, id: "Art501", title: "Changed" },
    });
    expect(valid).toMatchObject({ status: 200, body: { id: "Art500", title: "Changed" } });
    expect(await app.dataSource.manager.findOneBy(Article, { id: "Art501" })).toBeNull();
  });

  test("validates the list query", async () => {
    const page = await app.send("api/articles", { params: { take: "1" } });
    expect(page.status).toBe(200);
    expect(page.body.data).toHaveLength(1);

    const invalid = await app.send("api/articles", { params: { take: "0" } });
    expect(invalid).toMatchObject(invalidPayload);
  });
});
