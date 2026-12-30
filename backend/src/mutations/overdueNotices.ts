import { EntityManager, In } from "typeorm";

import { getAppDataSource } from "@/db";
import { InvoiceDocument } from "@/db/entities/documents";
import { OverdueNotice } from "@/db/entities/overdue_notice";
import { ErrorCode } from "@/global/types/backendTypes";
import { ApiError } from "@/helpers/apiErrors";
import { OverdueNoticeCreatePayload, OverdueNoticeUpdatePayload } from "@/schemas/orders";

// Shared by the API and the tools of the AI assistants.
// The callers check the permission of the user and parse the payload with its schema.

/** Referenced invoice documents must exist on the order of the overdue notice. */
async function checkInvoiceDocuments(
  manager: EntityManager,
  orderId: string,
  invoiceDocumentIds: string[],
) {
  // The schema guarantees distinct IDs, so the count has to match.
  const count = await manager.countBy(InvoiceDocument, {
    id: In(invoiceDocumentIds),
    order_id: orderId,
  });
  if (count !== invoiceDocumentIds.length) {
    throw new ApiError(
      ErrorCode.OVERDUE_NOTICE_INVOICE_NOT_FOUND,
      400,
      "Referenced invoices must exist on the same order.",
    );
  }
}

export async function createOverdueNotice(
  payload: OverdueNoticeCreatePayload,
): Promise<OverdueNotice> {
  const dataSource = getAppDataSource();
  const payloadWitDocuments = {
    ...payload,
    invoice_documents: payload.invoice_documents.map((id) => ({ id })),
  };

  const overdueNotice = dataSource.manager.create(OverdueNotice, { ...payloadWitDocuments });

  await dataSource.transaction(async (transactionalEntityManager) => {
    await checkInvoiceDocuments(
      transactionalEntityManager,
      payload.order_id,
      payload.invoice_documents,
    );
    await transactionalEntityManager.insert(OverdueNotice, overdueNotice);
    await transactionalEntityManager
      .createQueryBuilder()
      .relation(OverdueNotice, "invoice_documents")
      .of(overdueNotice)
      .add(payloadWitDocuments.invoice_documents);
  });

  return overdueNotice;
}

export async function updateOverdueNotice(
  id: number,
  payload: OverdueNoticeUpdatePayload,
): Promise<OverdueNotice> {
  const dataSource = getAppDataSource();

  const { invoice_documents: invoiceDocuments, ...payloadWithoutDocuments } = payload;

  const overdueNotice = await dataSource.transaction(async (transactionalEntityManager) => {
    const stored = await transactionalEntityManager.findOne(OverdueNotice, {
      where: { id },
      relations: { invoice_documents: true },
    });
    if (!stored) return null;

    // Check the combined state: a new order must also hold the stored invoice documents.
    if (invoiceDocuments !== undefined || payload.order_id !== undefined) {
      const invoiceDocumentIds =
        invoiceDocuments ?? stored.invoice_documents.map((document) => document.id);
      await checkInvoiceDocuments(
        transactionalEntityManager,
        payload.order_id ?? stored.order_id,
        invoiceDocumentIds,
      );
    }

    if (Object.keys(payloadWithoutDocuments).length > 0) {
      await transactionalEntityManager.update(OverdueNotice, id, payloadWithoutDocuments);
    }
    if (invoiceDocuments !== undefined) {
      await transactionalEntityManager
        .createQueryBuilder()
        .relation(OverdueNotice, "invoice_documents")
        .of(stored)
        .addAndRemove(
          invoiceDocuments.map((documentId) => ({ id: documentId })),
          stored.invoice_documents,
        );
    }
    return transactionalEntityManager.findOne(OverdueNotice, {
      where: { id },
      relations: { invoice_documents: true },
    });
  });

  if (overdueNotice == null) throw new ApiError(ErrorCode.ENTITY_NOT_FOUND);
  return overdueNotice;
}
