import {
  DeepPartial,
  DeleteResult,
  EntityManager,
  EntityTarget,
  FindOptionsWhere,
  In,
  ObjectLiteral,
} from "typeorm";

import { getAppDataSource } from "@/db";
import { InvoiceDocument } from "@/db/entities/documents";
import { ErrorCode } from "@/global/types/backendTypes";
import { ApiError } from "@/helpers/apiErrors";
import { markOrderAsChanged } from "@/mutations/orders";

// What saving an offer, an invoice and a credit note and deleting any sub-order has in common.

/** Deletes an offer, invoice, credit note or overdue notice with its items, unless it has been issued. */
export async function deleteSubOrder(
  tables: {
    entity: EntityTarget<ObjectLiteral>;
    documentEntity: EntityTarget<ObjectLiteral>;
    /** The column of the document with the ID of the sub-order */
    documentForeignKey: string;
  },
  id: number,
): Promise<DeleteResult> {
  const { manager } = getAppDataSource();
  if (await manager.existsBy(tables.documentEntity, { [tables.documentForeignKey]: id })) {
    throw new ApiError(ErrorCode.FK_CONSTRAINT_DOCUMENT);
  }

  const result = await manager.delete(tables.entity, { id });
  if (!result.affected) throw new ApiError(ErrorCode.ENTITY_NOT_FOUND);
  return result;
}

interface SubOrderTables<SubOrder extends ObjectLiteral> {
  entity: EntityTarget<SubOrder>;
  itemEntity: EntityTarget<ObjectLiteral>;
  /** The column of the item with the ID of the sub-order */
  itemForeignKey: string;
}

export async function insertWithItems<SubOrder extends ObjectLiteral>(
  { entity, itemEntity, itemForeignKey }: SubOrderTables<SubOrder>,
  payload: { order_id: string; items: object[] },
  /** Runs in the transaction, before anything is saved */
  check?: (manager: EntityManager) => Promise<void>,
): Promise<SubOrder> {
  const dataSource = getAppDataSource();
  const subOrder = dataSource.manager.create(entity, {
    ...payload,
  } as unknown as DeepPartial<SubOrder>);

  await dataSource.transaction(async (manager) => {
    await check?.(manager);
    await manager.insert(entity, subOrder);
    await markOrderAsChanged(manager, payload.order_id);
    await manager.insert(
      itemEntity,
      payload.items.map((item) => ({ ...item, [itemForeignKey]: subOrder.id })),
    );
  });

  return subOrder;
}

/** Updates the given fields and, if there are `items`, replaces all items with them. */
export async function updateWithItems<SubOrder extends ObjectLiteral>(
  { entity, itemEntity, itemForeignKey }: SubOrderTables<SubOrder>,
  id: number,
  { items, ...fields }: { items?: object[] },
  /** Runs in the transaction, before anything is saved */
  check?: (manager: EntityManager, stored: SubOrder) => Promise<void>,
): Promise<SubOrder> {
  return await getAppDataSource().transaction(async (manager) => {
    const where = { id } as unknown as FindOptionsWhere<SubOrder>;
    const stored = await manager.findOneBy(entity, where);
    // update() ignores a missing record instead of failing
    if (!stored) throw new ApiError(ErrorCode.ENTITY_NOT_FOUND);
    await check?.(manager, stored);

    // unlike save(), update() also writes unchanged values such as the id, so that the trigger sets
    // updated_at when only the items change
    await manager.update<ObjectLiteral>(entity, id, { ...fields, id });

    if (items !== undefined) {
      await manager.delete(itemEntity, { [itemForeignKey]: id });
      await manager.insert(
        itemEntity,
        items.map((item) => ({ ...item, [itemForeignKey]: id })),
      );
    }
    return await manager.findOneByOrFail(entity, where);
  });
}

/** The invoice documents that a credit note or overdue notice refers to; they must be of the same order. */
export async function getReferencedInvoiceDocuments(
  manager: EntityManager,
  orderId: string,
  /** Distinct, which the schemas guarantee */
  ids: string[],
  errorCode: ErrorCode,
): Promise<InvoiceDocument[]> {
  const documents = await manager.findBy(InvoiceDocument, { id: In(ids), order_id: orderId });
  if (documents.length !== ids.length) {
    throw new ApiError(errorCode, 400, "Referenced invoices must exist on the same order.");
  }
  return documents;
}
