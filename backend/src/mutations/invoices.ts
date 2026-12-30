import { getAppDataSource } from "@/db";
import { InvoiceDocumentItem } from "@/db/entities/document_items";
import { InvoiceDocument } from "@/db/entities/documents";
import { Invoice } from "@/db/entities/invoice";
import { InvoiceItem } from "@/db/entities/order_items";
import { DocumentKind, PaymentStatus } from "@/global/types/appTypes";
import { ErrorCode } from "@/global/types/backendTypes";
import { ApiError, isSQLiteConstraintErrorOnColumn } from "@/helpers/apiErrors";
import { copyItems, copyOrderData, getNextDocumentId } from "@/helpers/documents";
import { markOrderAsChanged } from "@/mutations/orders";
import { onInvoicePaid } from "@/mutations/statuses";
import { buildZugferdInvoiceData, validateZugferdInvoiceData } from "@/pdf/zugferd";
import { InvoiceCreatePayload, InvoiceUpdatePayload } from "@/schemas/orders";

// Shared by the API and the tools of the AI assistants.
// The callers check the permission of the user and parse the payload with its schema.

export async function createInvoice(payload: InvoiceCreatePayload): Promise<Invoice> {
  const dataSource = getAppDataSource();

  const invoice = dataSource.manager.create(Invoice, { ...payload });

  await dataSource.transaction(async (transactionalEntityManager) => {
    await transactionalEntityManager.insert(Invoice, invoice);
    await markOrderAsChanged(transactionalEntityManager, payload.order_id);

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
    // update() ignores a missing record instead of failing
    const stored = await transactionalEntityManager.findOneBy(Invoice, { id });
    if (!stored) {
      throw new ApiError(ErrorCode.ENTITY_NOT_FOUND);
    }
    // unlike save(), update() also writes unchanged values, so that the trigger sets updated_at
    // when only the items change
    await transactionalEntityManager.update(Invoice, id, invoiceWithoutItems);
    if (payload.status === PaymentStatus.paid && stored.status !== PaymentStatus.paid) {
      await onInvoicePaid(transactionalEntityManager, id);
    }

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

/** Issues the invoice: its document is what the client receives. */
export async function createInvoiceDocument(id: number): Promise<InvoiceDocument> {
  const dataSource = getAppDataSource();
  const invoice = await dataSource.manager.findOne(Invoice, {
    where: { id },
    relations: { order: { client: true }, items: true },
  });
  if (!invoice) {
    throw new ApiError(ErrorCode.ENTITY_NOT_FOUND);
  }

  const document = dataSource.manager.create(InvoiceDocument, {
    ...copyOrderData(invoice.order),
    id: await getNextDocumentId(dataSource.manager, DocumentKind.invoice, invoice.invoice_date),
    invoice_id: invoice.id,
    invoice_date: invoice.invoice_date,
    service_dates: invoice.service_dates,
    payment_target: invoice.payment_target,
    can_have_cash_discount: invoice.order.can_have_cash_discount,
    discount_duration: invoice.order.discount_duration,
    discount_percentage: invoice.order.discount_percentage,
  });

  try {
    // Document items are inserted separately, so validate the source items before saving.
    validateZugferdInvoiceData(buildZugferdInvoiceData({ ...document, items: invoice.items }));
    await dataSource.transaction(async (transactionalEntityManager) => {
      await transactionalEntityManager.insert(InvoiceDocument, document);

      await transactionalEntityManager.insert(
        InvoiceDocumentItem,
        copyItems(invoice.items, { invoice_document_id: document.id }),
      );
      if (invoice.status === PaymentStatus.initial) {
        await transactionalEntityManager.update(Invoice, id, { status: PaymentStatus.open });
      }
    });

    return document;
  } catch (error) {
    if (isSQLiteConstraintErrorOnColumn(error, "invoice_document.invoice_id")) {
      throw new ApiError(ErrorCode.DUPLICATE_DOCUMENT, 409);
    }
    throw error;
  }
}
