import { getAppDataSource } from "@/db";
import { Invoice } from "@/db/entities/invoice";
import { InvoiceItem } from "@/db/entities/order_items";
import { ErrorCode } from "@/global/types/backendTypes";
import { ApiError } from "@/helpers/apiErrors";
import { InvoiceCreatePayload, InvoiceUpdatePayload } from "@/schemas/orders";

// Shared by the API and the tools of the AI assistants.
// The callers check the permission of the user and parse the payload with its schema.

export async function createInvoice(payload: InvoiceCreatePayload): Promise<Invoice> {
  const dataSource = getAppDataSource();

  const invoice = dataSource.manager.create(Invoice, { ...payload });

  await dataSource.transaction(async (transactionalEntityManager) => {
    await transactionalEntityManager.insert(Invoice, invoice);

    await transactionalEntityManager.insert(
      InvoiceItem,
      payload.items.map((item) => ({ ...item, invoice_id: invoice.id })),
    );
  });

  return invoice;
}

export async function updateInvoice(id: number, payload: InvoiceUpdatePayload): Promise<Invoice> {
  const dataSource = getAppDataSource();

  const invoiceWithoutItems = { ...payload, items: undefined, id };

  await dataSource.transaction(async (transactionalEntityManager) => {
    // save() would insert a missing record instead of failing
    if (!(await transactionalEntityManager.existsBy(Invoice, { id: invoiceWithoutItems.id }))) {
      throw new ApiError(ErrorCode.ENTITY_NOT_FOUND);
    }
    await transactionalEntityManager.save(Invoice, invoiceWithoutItems);

    if (payload.items == null) return;

    await transactionalEntityManager.delete(InvoiceItem, {
      invoice_id: invoiceWithoutItems.id,
    });

    await transactionalEntityManager.insert(
      InvoiceItem,
      payload.items.map((item) => ({ ...item, invoice_id: id })),
    );
  });

  const invoice = await dataSource.manager.findOne(Invoice, {
    where: { id },
  });

  if (invoice == null) throw new ApiError(ErrorCode.ENTITY_NOT_FOUND);
  return invoice;
}
