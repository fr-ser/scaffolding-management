import { EntityManager } from "typeorm";

import { getAppDataSource } from "@/db";
import { CreditNote } from "@/db/entities/credit_note";
import {
  CreditNoteDocument,
  InvoiceDocument,
  OfferDocument,
  OverdueNoticeDocument,
} from "@/db/entities/documents";
import { Invoice } from "@/db/entities/invoice";
import { Offer } from "@/db/entities/offer";
import { Order } from "@/db/entities/order";
import { OverdueNotice } from "@/db/entities/overdue_notice";
import { ErrorCode } from "@/global/types/backendTypes";
import { ApiError, isSQLiteConstraintError } from "@/helpers/apiErrors";
import { deleteAttachments } from "@/helpers/attachments";
import { logError } from "@/helpers/logging";
import { OrderCreatePayload, OrderUpdatePayload } from "@/schemas/orders";

// Shared by the API and the tools of the AI assistants.
// The callers check the permission of the user and parse the payload with its schema.

export async function createOrder(payload: OrderCreatePayload): Promise<Order> {
  const dataSource = getAppDataSource();
  const maxId = await dataSource.manager.query(
    `SELECT max(cast(substr(id,2) as integer)) as max_id from "order"`,
  );
  const order = dataSource.manager.create(Order, {
    ...payload,
    id: `A${maxId[0].max_id + 1}`,
  });
  return await dataSource.manager.save(Order, order);
}

export async function updateOrder(id: string, payload: OrderUpdatePayload): Promise<void> {
  const { manager } = getAppDataSource();
  if (!(await manager.existsBy(Order, { id }))) throw new ApiError(ErrorCode.ENTITY_NOT_FOUND);
  if (Object.keys(payload).length > 0) await manager.update(Order, id, payload);
}

/** Deletes an order with everything that has not been issued yet and its attachments. */
export async function deleteOrder(id: string): Promise<void> {
  const dataSource = getAppDataSource();
  let wasDeleted: boolean;
  try {
    wasDeleted = await dataSource.transaction(async (transactionalEntityManager) => {
      await transactionalEntityManager.delete(OverdueNotice, { order_id: id });
      await transactionalEntityManager.delete(Invoice, { order_id: id });
      await transactionalEntityManager.delete(CreditNote, { order_id: id });
      await transactionalEntityManager.delete(Offer, { order_id: id });
      const { affected } = await transactionalEntityManager.delete(Order, { id });
      return Boolean(affected);
    });
  } catch (error) {
    if (!isSQLiteConstraintError(error)) throw error;

    const subOrderCounts = await Promise.all([
      dataSource.manager.countBy(InvoiceDocument, { order_id: id }),
      dataSource.manager.countBy(OfferDocument, { order_id: id }),
      dataSource.manager.countBy(OverdueNoticeDocument, { order_id: id }),
      dataSource.manager.countBy(CreditNoteDocument, { order_id: id }),
    ]);

    if (subOrderCounts.reduce((a, b) => a + b, 0) > 0) {
      throw new ApiError(ErrorCode.FK_CONSTRAINT_DOCUMENT);
    }
    throw error;
  }

  try {
    if (wasDeleted) await deleteAttachments(id);
  } catch (error) {
    // the order is already deleted, so the request has not failed
    logError(`Could not delete the attachments of the deleted order ${id}`, error);
  }
}

/** Adding a sub-order (e.g. an invoice) counts as a change of its order. */
export async function markOrderAsChanged(manager: EntityManager, id: string): Promise<void> {
  // any update makes the trigger set updated_at
  await manager.update(Order, id, { id });
}
