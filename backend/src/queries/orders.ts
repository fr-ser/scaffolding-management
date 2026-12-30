import { FindOptionsOrder, FindOptionsRelations } from "typeorm";

import { getAppDataSource } from "@/db";
import { Order } from "@/db/entities/order";
import { OfferStatus, OrderStatus, OverdueNoticePaymentStatus } from "@/global/types/appTypes";
import { PaginationResponse } from "@/global/types/backendTypes";
import { getBusinessDate } from "@/helpers/dates";
import { OrderListQuery, ReportQuery } from "@/schemas/orders";

import { UNPAID_STATUSES } from "./invoices";
import { clientNameContains, contains, getSearchPattern } from "./search";

// Shared by the API and the tools of the AI assistants.
// The callers check whether the user may see the sub-orders (`SUB_ORDERS_VIEW`).

/** `detailed` adds the client and the sub-orders without their items. */
export async function findOrders({
  skip,
  take,
  search,
  detailed,
  clientId,
}: OrderListQuery): Promise<PaginationResponse<Order>> {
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

  if (search) {
    const clientName = clientNameContains("client", search);
    databaseQuery = databaseQuery.andWhere(
      `(${contains("order.id")} OR ${contains("order.title")} OR ${clientName.condition})`,
      { search: getSearchPattern(search), ...clientName.parameters },
    );
  }

  if (clientId) {
    databaseQuery = databaseQuery.andWhere("order.client_id = :clientId", { clientId });
  }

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
}: ReportQuery): Promise<PaginationResponse<Order>> {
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
    "(invoices.status in(:...overdueInvoiceStatus) and :today > invoices.payment_target)",
    {
      today,
      overdueInvoiceStatus: UNPAID_STATUSES,
    },
  );
  databaseQuery = databaseQuery.andWhere(
    "invoices.id is not null or overdue_notices.id is not null or offers.id is not null",
  );

  const [data, totalCount] = await databaseQuery.getManyAndCount();
  return { data, totalCount };
}

/** Orders in preparation with their client. */
export async function findPreparedOrders({
  skip,
  take,
}: ReportQuery): Promise<PaginationResponse<Order>> {
  const dataSource = getAppDataSource();

  const databaseQuery = dataSource
    .getRepository(Order)
    .createQueryBuilder("order")
    .leftJoinAndSelect("order.client", "client")
    .where("order.status = :isPrepared", { isPrepared: OrderStatus.preparation })
    .orderBy("order.created_at", "DESC")
    .take(take)
    .skip(skip);

  const [data, totalCount] = await databaseQuery.getManyAndCount();
  return { data, totalCount };
}
