import {
  EntityTarget,
  FindOptionsOrder,
  FindOptionsRelations,
  ObjectLiteral,
  SelectQueryBuilder,
} from "typeorm";

import { getAppDataSource } from "@/db";
import { Order } from "@/db/entities/order";
import {
  OfferStatus,
  OrderStatus,
  OverdueNoticePaymentStatus,
  PaymentStatus,
} from "@/global/types/appTypes";
import { PaginationResponse } from "@/global/types/backendTypes";
import { getBusinessDate } from "@/helpers/dates";
import { documentTables } from "@/helpers/documents";
import { ListQuery } from "@/schemas/common";
import { OrderListQuery } from "@/schemas/orders";

import { contains, everyWordContained, getClientNameColumns, getSearchPattern } from "./search";
import { createSimilarSearch } from "./similar";

// Shared by the API and the tools of the AI assistants.
// The callers check whether the user may see the sub-orders (`SUB_ORDERS_VIEW`).

/**
 * The number of a document or its start, e.g. "2026-12-0" or "A2026-12-03".
 * Other texts are not searched for in the numbers, as e.g. "12" is in all numbers of December.
 */
const DOCUMENT_NUMBER = /^[a-z]?\d+-\d/i;

interface OrderIds {
  /** Only these orders, e.g. those that are like the search text. */
  orderIds?: string[];
}

/** Limits the orders to those that match the search; the query must have joined the "client". */
function addSearch(query: SelectQueryBuilder<Order>, search: string) {
  const words = everyWordContained(["order.title", ...getClientNameColumns("client")], search);
  const conditions = [contains("order.id"), words.condition];
  if (DOCUMENT_NUMBER.test(search.trim())) {
    conditions.push(
      ...Object.values(documentTables).map(({ entity }) => {
        const documents = query
          .subQuery()
          .select("document.order_id")
          .from(entity as EntityTarget<ObjectLiteral>, "document")
          .where(contains("document.id"));
        return `order.id IN ${documents.getQuery()}`;
      }),
    );
  }
  query.andWhere(`(${conditions.join(" OR ")})`, {
    search: getSearchPattern(search),
    ...words.parameters,
  });
}

/** The best matches for a search text, whose words are only spelled or sound like those of the title and the client. */
export async function findSimilarOrderIds(
  search: string,
  limit: number,
  clientId?: string,
): Promise<string[]> {
  // another number is another document, not a similar one
  if (DOCUMENT_NUMBER.test(search.trim())) return [];
  const orders = await getAppDataSource().manager.find(Order, {
    select: {
      id: true,
      title: true,
      client: { id: true, first_name: true, last_name: true, company_name: true },
    },
    relations: { client: true },
    where: clientId ? { client_id: clientId } : {},
    order: { created_at: "DESC" },
  });
  const find = createSimilarSearch(orders, ({ title, client }) =>
    [title, client.first_name, client.last_name, client.company_name].join(" "),
  );
  return find(search, { limit }).map(({ id }) => id);
}

/** `detailed` adds the client and the sub-orders without their items. */
export async function findOrders({
  skip,
  take,
  search,
  detailed,
  clientId,
  orderIds,
}: OrderListQuery & OrderIds): Promise<PaginationResponse<Order>> {
  let databaseQuery = getAppDataSource()
    .getRepository(Order)
    .createQueryBuilder("order")
    .orderBy("order.created_at", "DESC")
    // take/skip (unlike limit/offset) count orders, not the rows of the joined sub-orders
    .take(take)
    .skip(skip);

  if (detailed) {
    databaseQuery = databaseQuery
      .leftJoinAndSelect("order.client", "client")
      .leftJoinAndSelect("order.offers", "offers")
      .leftJoinAndSelect("order.overdue_notices", "overdue_notices")
      .leftJoinAndSelect("order.invoices", "invoices")
      .leftJoinAndSelect("order.credit_notes", "credit_notes");
  } else if (search) {
    databaseQuery = databaseQuery.leftJoin("order.client", "client");
  }

  if (search) addSearch(databaseQuery, search);

  if (clientId) {
    databaseQuery = databaseQuery.andWhere("order.client_id = :clientId", { clientId });
  }
  if (orderIds) databaseQuery.andWhere("order.id IN (:...orderIds)", { orderIds });

  const [data, totalCount] = await databaseQuery.getManyAndCount();
  return { data, totalCount };
}

/** An order with its client and, if `withSubOrders`, its sub-orders with their items. */
export function findOrder(
  id: string,
  { withSubOrders }: { withSubOrders: boolean },
): Promise<Order | null> {
  const subOrders: FindOptionsRelations<Order> = {
    offers: { items: true, documents: true },
    overdue_notices: { invoice_documents: { items: true }, documents: true },
    invoices: { items: true, documents: true },
    credit_notes: { items: true, documents: true },
  };
  // without this, SQLite returns the items in any order, but they are shown and printed in the order they were saved
  const byId = { id: "ASC" } as const;
  const inSavedOrder: FindOptionsOrder<Order> = {
    offers: { ...byId, items: byId, documents: byId },
    overdue_notices: { ...byId, invoice_documents: byId, documents: byId },
    invoices: { ...byId, items: byId, documents: byId },
    credit_notes: { ...byId, items: byId, documents: byId },
  };
  return getAppDataSource().manager.findOne(Order, {
    relations: { client: true, ...(withSubOrders && subOrders) },
    where: { id },
    ...(withSubOrders && { order: inSavedOrder }),
  });
}

/** Orders with offers, invoices or overdue notices past their date, joined with only those. */
export async function findOverdueOrders({
  skip,
  take,
  search,
  orderIds,
}: ListQuery & OrderIds): Promise<PaginationResponse<Order>> {
  // business dates refer to German local time, while SQLite's date('now') is UTC
  const today = getBusinessDate();

  const dataSource = getAppDataSource();

  // take/skip (unlike limit/offset) count orders, not the rows of the joined sub-orders
  let databaseQuery = dataSource
    .getRepository(Order)
    .createQueryBuilder("order")
    .leftJoinAndSelect("order.client", "client")
    .orderBy("order.created_at", "DESC")
    .take(take)
    .skip(skip);

  databaseQuery = databaseQuery.leftJoinAndSelect(
    "order.offers",
    "offers",
    "(offers.status = :overdueOfferStatus and :today > offers.offer_valid_until)",
    {
      overdueOfferStatus: OfferStatus.created,
      today,
    },
  );
  databaseQuery = databaseQuery.leftJoinAndSelect(
    "order.overdue_notices",
    "overdue_notices",
    "(overdue_notices.payment_status in(:...overdueOverdueNoticeStatus) and :today > overdue_notices.payment_target)",
    {
      today,
      overdueOverdueNoticeStatus: [
        OverdueNoticePaymentStatus.open,
        OverdueNoticePaymentStatus.partiallyPaid,
      ],
    },
  );
  databaseQuery = databaseQuery.leftJoinAndSelect(
    "order.invoices",
    "invoices",
    "(invoices.status = :overdueInvoiceStatus and :today > invoices.payment_target)",
    {
      today,
      overdueInvoiceStatus: PaymentStatus.open,
    },
  );
  databaseQuery = databaseQuery.andWhere(
    "(invoices.id is not null or overdue_notices.id is not null or offers.id is not null)",
  );
  if (search) addSearch(databaseQuery, search);
  if (orderIds) databaseQuery.andWhere("order.id IN (:...orderIds)", { orderIds });

  const [data, totalCount] = await databaseQuery.getManyAndCount();
  return { data, totalCount };
}

/** Orders in preparation with their client. */
export async function findPreparedOrders({
  skip,
  take,
  search,
  orderIds,
}: ListQuery & OrderIds): Promise<PaginationResponse<Order>> {
  const dataSource = getAppDataSource();

  const databaseQuery = dataSource
    .getRepository(Order)
    .createQueryBuilder("order")
    .leftJoinAndSelect("order.client", "client")
    .where("order.status = :isPrepared", { isPrepared: OrderStatus.preparation })
    .orderBy("order.created_at", "DESC")
    .take(take)
    .skip(skip);
  if (search) addSearch(databaseQuery, search);
  if (orderIds) databaseQuery.andWhere("order.id IN (:...orderIds)", { orderIds });

  const [data, totalCount] = await databaseQuery.getManyAndCount();
  return { data, totalCount };
}
