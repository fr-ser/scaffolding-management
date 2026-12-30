import { PaginationResponse } from "@/global/types/backendTypes";
import { findSimilarOrderIds } from "@/queries/orders";

// The searches of the assistants also return records that are only like the search text, as dictated names are often
// misspelled. They are listed separately as "similar", so that the assistant asks whether one of them is meant.

export const MAX_SIMILAR = 5;
// more than are returned, as a report or a kind of document has only some of the orders
const MAX_SIMILAR_ORDERS = 50;

type WithSimilar<Found, Similar> = PaginationResponse<Found> & { similar?: Similar[] };

/** They are also needed if some were found, e.g. "Schmitt" beside "Schmidt". */
export async function withSimilar<Item extends { id: string }, Similar>(
  { search, page }: { search?: string; page: number },
  found: PaginationResponse<Item>,
  findSimilar: (search: string, foundIds: string[]) => Promise<Similar[]>,
): Promise<WithSimilar<Item, Similar>> {
  if (!search || page > 1 || found.totalCount > found.data.length) return found;
  const similar = await findSimilar(
    search,
    found.data.map(({ id }) => id),
  );
  return similar.length > 0 ? { ...found, similar } : found;
}

interface OrderSearch {
  skip: number;
  take: number;
  search?: string;
  clientId?: string;
}

/**
 * For orders and what belongs to them, only if nothing is found:
 * without them, a misheard name looks as if there was no order.
 */
export async function withSimilarOrders<Query extends OrderSearch, Item>(
  query: Query,
  find: (query: Query & { orderIds?: string[] }) => Promise<PaginationResponse<Item>>,
  getOrderId: (item: Item) => string,
): Promise<WithSimilar<Item, Item>> {
  const found = await find(query);
  if (!query.search || found.totalCount > 0) return found;
  const orderIds = await findSimilarOrderIds(query.search, MAX_SIMILAR_ORDERS, query.clientId);
  if (orderIds.length === 0) return found;
  const { data } = await find({
    ...query,
    orderIds,
    search: undefined,
    skip: 0,
    take: MAX_SIMILAR_ORDERS,
  });
  const getRank = (item: Item) => orderIds.indexOf(getOrderId(item));
  const similar = data.sort((a, b) => getRank(a) - getRank(b)).slice(0, MAX_SIMILAR);
  return similar.length > 0 ? { ...found, similar } : found;
}
