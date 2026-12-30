import { beforeAll, describe, expect, test } from "vitest";

import { Article } from "@/db/entities/article";
import { ArticleKind } from "@/global/types/appTypes";
import { useTestApp } from "@/tests/api-utils";
import { getClient, getInvoiceDocument, getOfferDocument, getOrder } from "@/tests/factories";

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

describe.each(["clients", "orders", "documents"])(
  "search for %s by the name of the client",
  (path) => {
    const app = useTestApp();

    beforeAll(async () => {
      let count = 0;
      for (const [first_name, last_name, company_name] of [
        ["Max", "Müstermann", undefined],
        [undefined, "Müstermann", "Roofs Ltd"],
        ["Max", "Miller", undefined],
      ]) {
        const client = getClient({ first_name, last_name, company_name });
        const order = await getOrder({ client, title: "Work" }, app.dataSource);
        await getOfferDocument(
          {
            id: `A2026-12-0${++count}`,
            order_id: order.id,
            order_title: order.title,
            client_first_name: first_name,
            client_last_name: last_name,
            client_company_name: company_name,
          },
          app.dataSource,
        );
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
  },
);

describe("search across the title of an order, its client and its documents", () => {
  const app = useTestApp();
  const getIds = async (path: string, search: string) => {
    const response = await app.send(`api/${path}`, { params: { search } });
    expect(response.status).toBe(200);
    return response.body.data.map(({ id }: { id: string }) => id).sort();
  };

  beforeAll(async () => {
    const client = getClient({ company_name: "Roofs Ltd" });
    const order = await getOrder({ id: "A1", client, title: "Main Street 5" }, app.dataSource);
    const documentData = {
      order_id: order.id,
      order_title: order.title,
      client_company_name: "Roofs Ltd",
    };
    await getOfferDocument({ ...documentData, id: "A2026-12-01" }, app.dataSource);
    await getInvoiceDocument({ ...documentData, id: "2026-12-01" }, app.dataSource);
    await getOrder({ id: "A2", title: "Main Street 7" }, app.dataSource);
  });

  test.each([
    ["words of the title and the client", "main roofs", ["A1"], ["2026-12-01", "A2026-12-01"]],
    ["the number of an invoice", "2026-12-01", ["A1"], ["2026-12-01", "A2026-12-01"]],
    ["the number of an offer in lower case", "a2026-12-01", ["A1"], ["A2026-12-01"]],
    ["the start of a number", "2026-12", ["A1"], ["2026-12-01", "A2026-12-01"]],
    // in numbers of documents too, but does not look like one
    ["a part that many numbers have", "26", [], ["2026-12-01", "A2026-12-01"]],
  ])("%s", async (_, search, orderIds, documentIds) => {
    expect(await getIds("orders", search)).toEqual(orderIds);
    expect(await getIds("documents", search)).toEqual(documentIds);
  });
});
