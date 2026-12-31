import { DataSource } from "typeorm";

import { Invoice } from "@/db/entities/invoice";
import { Offer } from "@/db/entities/offer";
import { Order } from "@/db/entities/order";
import { OverdueNotice } from "@/db/entities/overdue_notice";
import { OrderStatus } from "@/global/types/appTypes";
import { getOverdueConditions } from "@/queries/overdue";

export async function getBlockedOrders(dataSource: DataSource) {
  return await dataSource.manager.find(Order, { where: { status: OrderStatus.blocked } });
}

export async function getOverdueOffers(dataSource: DataSource) {
  return await dataSource.manager
    .createQueryBuilder(Offer, "offers")
    .innerJoinAndSelect("offers.order", "order")
    .where(...getOverdueConditions().offers)
    .getMany();
}

export async function getOverdueInvoices(dataSource: DataSource) {
  return await dataSource.manager
    .createQueryBuilder(Invoice, "invoices")
    .innerJoinAndSelect("invoices.order", "order")
    .where(...getOverdueConditions().invoices)
    .getMany();
}

export async function getOverdueOverdueNotices(dataSource: DataSource) {
  return await dataSource.manager
    .createQueryBuilder(OverdueNotice, "overdue_notices")
    .innerJoinAndSelect("overdue_notices.order", "order")
    .where(...getOverdueConditions().overdue_notices)
    .getMany();
}
