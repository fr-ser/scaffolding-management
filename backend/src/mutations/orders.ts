import { EntityManager } from "typeorm";

import { getAppDataSource } from "@/db";
import { Order } from "@/db/entities/order";
import { ErrorCode } from "@/global/types/backendTypes";
import { ApiError } from "@/helpers/apiErrors";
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

/** Adding a sub-order (e.g. an invoice) counts as a change of its order. */
export async function markOrderAsChanged(manager: EntityManager, id: string): Promise<void> {
  // any update makes the trigger set updated_at
  await manager.update(Order, id, { id });
}
