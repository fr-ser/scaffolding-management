import { EntityManager, In } from "typeorm";

import { getAppDataSource } from "@/db";
import { CreditNote } from "@/db/entities/credit_note";
import { InvoiceDocument } from "@/db/entities/documents";
import { CreditNoteItem } from "@/db/entities/order_items";
import { ErrorCode } from "@/global/types/backendTypes";
import { ApiError } from "@/helpers/apiErrors";
import { CreditNoteCreatePayload, CreditNoteUpdatePayload } from "@/schemas/orders";

// Shared by the API and the tools of the AI assistants.
// The callers check the permission of the user and parse the payload with its schema.

/** Referenced invoice documents must exist on the order of the credit note. */
async function checkReferencedInvoiceDocuments(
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
      ErrorCode.CREDIT_NOTE_INVOICE_NOT_FOUND,
      400,
      "Referenced invoices must exist on the same order.",
    );
  }
}

export async function createCreditNote(payload: CreditNoteCreatePayload): Promise<CreditNote> {
  const dataSource = getAppDataSource();

  const creditNote = dataSource.manager.create(CreditNote, { ...payload });

  await dataSource.transaction(async (transactionalEntityManager) => {
    await checkReferencedInvoiceDocuments(
      transactionalEntityManager,
      payload.order_id,
      payload.referenced_invoice_document_ids,
    );
    await transactionalEntityManager.insert(CreditNote, creditNote);

    await transactionalEntityManager.insert(
      CreditNoteItem,
      payload.items.map((item) => ({ ...item, credit_note_id: creditNote.id })),
    );
  });

  return creditNote;
}

export async function updateCreditNote(
  id: number,
  payload: CreditNoteUpdatePayload,
): Promise<CreditNote> {
  const dataSource = getAppDataSource();

  const creditNoteWithoutItems = { ...payload, items: undefined, id };

  await dataSource.transaction(async (transactionalEntityManager) => {
    // save() would insert a missing record instead of failing
    if (
      !(await transactionalEntityManager.existsBy(CreditNote, { id: creditNoteWithoutItems.id }))
    ) {
      throw new ApiError(ErrorCode.ENTITY_NOT_FOUND);
    }
    // Check the combined state: a new order must also hold the stored references.
    if (payload.referenced_invoice_document_ids !== undefined || payload.order_id !== undefined) {
      const stored = await transactionalEntityManager.findOneBy(CreditNote, {
        id,
      });
      const ids =
        payload.referenced_invoice_document_ids ?? stored?.referenced_invoice_document_ids;
      const orderId = payload.order_id ?? stored?.order_id;
      // Credit notes created before references were required may still have none.
      if (orderId !== undefined && ids?.length) {
        await checkReferencedInvoiceDocuments(transactionalEntityManager, orderId, ids);
      }
    }
    await transactionalEntityManager.save(CreditNote, creditNoteWithoutItems);

    if (payload.items == null) return;

    await transactionalEntityManager.delete(CreditNoteItem, {
      credit_note_id: creditNoteWithoutItems.id,
    });

    await transactionalEntityManager.insert(
      CreditNoteItem,
      payload.items.map((item) => ({ ...item, credit_note_id: id })),
    );
  });

  const creditNote = await dataSource.manager.findOne(CreditNote, {
    where: { id },
  });

  if (creditNote == null) throw new ApiError(ErrorCode.ENTITY_NOT_FOUND);
  return creditNote;
}
