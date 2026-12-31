import { getAppDataSource } from "@/db";
import { InvoiceDocumentItem } from "@/db/entities/document_items";
import { InvoiceDocument } from "@/db/entities/documents";
import { Invoice } from "@/db/entities/invoice";
import { InvoiceItem } from "@/db/entities/order_items";
import { DocumentKind, PaymentStatus } from "@/global/types/appTypes";
import { ErrorCode } from "@/global/types/backendTypes";
import { ApiError, isSQLiteConstraintErrorOnColumn } from "@/helpers/apiErrors";
import { copyItems, copyOrderData, getNextDocumentId } from "@/helpers/documents";
import { insertWithItems, updateWithItems } from "@/mutations/subOrders";
import { buildZugferdInvoiceData, validateZugferdInvoiceData } from "@/pdf/zugferd";
import { InvoiceCreatePayload, InvoiceUpdatePayload } from "@/schemas/orders";

// Shared by the API and the tools of the AI assistants.
// The callers check the permission of the user and parse the payload with its schema.

const tables = { entity: Invoice, itemEntity: InvoiceItem, itemForeignKey: "invoice_id" };

export function createInvoice(payload: InvoiceCreatePayload): Promise<Invoice> {
  return insertWithItems(tables, payload);
}

export function updateInvoice(id: number, payload: InvoiceUpdatePayload): Promise<Invoice> {
  return updateWithItems(tables, id, payload);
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
