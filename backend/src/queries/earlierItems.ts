import { setImmediate } from "node:timers/promises";

import { getAppDataSource } from "@/db";
import { Article } from "@/db/entities/article";
import { InvoiceItem } from "@/db/entities/order_items";
import { ArticleKind } from "@/global/types/appTypes";

import { createSimilarSearch } from "./similar";

// Shared by the tools of the AI assistants, which may only be called by users that see the sub-orders (`SUB_ORDERS_VIEW`).

/** The latest charges are enough to show what is usual. */
const MAX_CHARGES = 5;

interface EarlierItem {
  title: string;
  description: string;
  unit: string | null;
  price: number | null;
  amount: number | null;
  invoice_date: string;
  order_id: string;
  order_title: string;
}

interface EarlierItemsQuery {
  searches: string[];
  clientId?: string;
  /** The most titles for each search. */
  limit: number;
  /** The price list needs its own permission (`ARTICLES_VIEW`). */
  withListPrices: boolean;
}

const getKey = (title: string) => title.trim().toLowerCase();

/**
 * What the company charged for before, for each search text.
 * Many articles have no price, many items are no articles, and one title comes with several units and prices,
 * so each title is one result with its latest charges.
 */
export async function findEarlierItems({
  searches,
  clientId,
  limit,
  withListPrices,
}: EarlierItemsQuery) {
  const { manager } = getAppDataSource();
  const query = manager
    .createQueryBuilder(InvoiceItem, "item")
    .innerJoin("item.invoice", "invoice")
    .innerJoin("invoice.order", "order")
    .select([
      "item.title AS title",
      "item.description AS description",
      "item.unit AS unit",
      "item.price AS price",
      "item.amount AS amount",
      "invoice.invoice_date AS invoice_date",
      "order.id AS order_id",
      "order.title AS order_title",
    ])
    .where("item.kind = :kind", { kind: ArticleKind.item })
    .orderBy("invoice.invoice_date", "DESC")
    .addOrderBy("item.id", "DESC");
  if (clientId) query.andWhere("order.client_id = :clientId", { clientId });

  const itemsByTitle = new Map<string, EarlierItem[]>();
  for (const item of await query.getRawMany<EarlierItem>()) {
    const key = getKey(item.title);
    const others = itemsByTitle.get(key);
    if (others) others.push(item);
    else itemsByTitle.set(key, [item]);
  }
  // the usual titles win over equally good matches that were charged only once, e.g. "Standzeit" over "Standzeit House 13"
  const earlierItems = [...itemsByTitle.values()].sort((a, b) => b.length - a.length);
  const findByTitle = createSimilarSearch(earlierItems, ([latest]) => latest.title);
  // only prepared if it is needed, as the descriptions have far more words than the titles
  let findByDescription: typeof findByTitle | undefined;
  const find = (search: string) => {
    const found = findByTitle(search, { limit });
    if (found.length > 0) return found;
    findByDescription ??= createSimilarSearch(earlierItems, ([latest]) => latest.description);
    return findByDescription(search, { limit });
  };

  const articles = withListPrices
    ? await manager.findBy(Article, { kind: ArticleKind.item })
    : undefined;
  const describe = (items: EarlierItem[]) => ({
    title: items[0].title.trim(),
    description: items[0].description,
    times_charged: items.length,
    latest_charges: items
      .slice(0, MAX_CHARGES)
      .map(({ price, unit, amount, invoice_date, order_id, order_title }) => ({
        price,
        unit,
        amount,
        invoice_date,
        order_id,
        order_title,
      })),
    articles: articles
      ?.filter(({ title }) => getKey(title) === getKey(items[0].title))
      .map(({ id, unit, price }) => ({ id, unit, price })),
  });

  const results = [];
  for (const search of searches) {
    // lets the app answer other requests in between
    await setImmediate();
    results.push({ search, items: find(search).map(describe) });
  }
  return results;
}
