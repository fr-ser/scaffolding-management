import { beforeAll, describe, expect, test } from "vitest";

import { Article } from "@/db/entities/article";
import { ArticleKind } from "@/global/types/appTypes";
import { useTestApp } from "@/tests/api-utils";
import { getClient, getOfferDocument, getOrder } from "@/tests/factories";

/** Every list with a search uses the helpers of `queries/search.ts`. */
describe.each(["clients", "orders", "documents", "articles"])("search for %s", (path) => {
  const app = useTestApp();

  beforeAll(async () => {
    for (const [index, title] of [
      "5 % off_season",
      "50 days off season",
      "C:\\roof",
      "Dachgerüst",
      "Überdachung",
    ].entries()) {
      const client = getClient({ company_name: title });
      const order = await getOrder({ client, title }, app.dataSource);
      await getOfferDocument(
        { id: `A2026-12-0${index}`, order_id: order.id, order_title: title },
        app.dataSource,
      );
      await app.dataSource.manager.save(Article, {
        id: `R${index}`,
        kind: ArticleKind.item,
        title,
        description: "Description",
      });
    }
  });

  test.each([
    ["ignores case and spaces around the text", " OFF ", 2],
    ["finds a percent sign, not any text", "5 %", 1],
    ["finds an underscore, not any character", "off_season", 1],
    ["finds a backslash", "C:\\r", 1],
    ["ignores the case of umlauts", "GERÜST", 1],
    ["ignores the case of a stored capital umlaut", "überdachung", 1],
    ["does not take an umlaut for its vowel", "gerust", 0],
    ["finds nothing for an unknown text", "unknown", 0],
  ])("%s", async (_, search, count) => {
    const response = await app.send(`api/${path}`, { params: { search } });
    expect(response).toMatchObject({ status: 200, body: { totalCount: count } });
    expect(response.body.data).toHaveLength(count);
  });

  test("rejects a text that is too long for SQLite", async () => {
    const response = await app.send(`api/${path}`, { params: { search: "x".repeat(201) } });
    expect(response.status).toBe(400);
  });
});

describe.each(["clients", "orders"])("search for %s by the name of the client", (path) => {
  const app = useTestApp();

  beforeAll(async () => {
    for (const [first_name, last_name, company_name] of [
      ["Max", "Müstermann", undefined],
      [undefined, "Müstermann", "Roofs Ltd"],
      ["Max", "Miller", undefined],
    ]) {
      const client = getClient({ first_name, last_name, company_name });
      await getOrder({ client, title: "Work" }, app.dataSource);
    }
  });

  test.each([
    ["Max Müstermann", 1],
    ["MÜSTERMANN max", 1],
    ["müst", 2],
    ["roofs müstermann", 1],
    ["Max Roofs", 0],
  ])("%s", async (search, count) => {
    const response = await app.send(`api/${path}`, { params: { search } });
    expect(response).toMatchObject({ status: 200, body: { totalCount: count } });
    expect(response.body.data).toHaveLength(count);
  });
});
