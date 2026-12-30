import { DataSource, In, LessThan } from "typeorm";

import { Invoice } from "@/db/entities/invoice";
import { Offer } from "@/db/entities/offer";
import { Order } from "@/db/entities/order";
import { OverdueNotice } from "@/db/entities/overdue_notice";
import { OfferStatus, OrderStatus, OverdueNoticePaymentStatus } from "@/global/types/appTypes";
import { getBusinessDate } from "@/helpers/dates";
import { UNPAID_STATUSES } from "@/queries/invoices";

export async function getBlockedOrders(dataSource: DataSource) {
  return await dataSource.manager.find(Order, { where: { status: OrderStatus.blocked } });
}

export async function getOverdueOffers(dataSource: DataSource) {
  return await dataSource.manager.find(Offer, {
    relations: { order: true },
    where: {
      status: OfferStatus.created,
      offer_valid_until: LessThan(getBusinessDate()),
    },
  });
}

export async function getOverdueInvoices(dataSource: DataSource) {
  return await dataSource.manager.find(Invoice, {
    relations: { order: true },
    where: {
      status: In(UNPAID_STATUSES),
      payment_target: LessThan(getBusinessDate()),
    },
  });
}

export async function getOverdueOverdueNotices(dataSource: DataSource) {
  return await dataSource.manager.find(OverdueNotice, {
    relations: { order: true },
    where: {
      payment_target: LessThan(getBusinessDate()),
      payment_status: In([
        OverdueNoticePaymentStatus.open,
        OverdueNoticePaymentStatus.partiallyPaid,
      ]),
    },
  });
}
