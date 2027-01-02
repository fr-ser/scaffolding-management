import { getAppDataSource } from "@/db";
import { CreditNote } from "@/db/entities/credit_note";
import { CreditNoteDocumentItem } from "@/db/entities/document_items";
import { CreditNoteDocument } from "@/db/entities/documents";
import { CreditNoteItem } from "@/db/entities/order_items";
import { DocumentKind } from "@/global/types/appTypes";
import { ErrorCode } from "@/global/types/backendTypes";
import { ApiError, isSQLiteConstraintErrorOnColumn } from "@/helpers/apiErrors";
import { copyItems, copyOrderData, getNextDocumentId } from "@/helpers/documents";
import {
  getReferencedInvoiceDocuments,
  insertWithItems,
  updateWithItems,
} from "@/mutations/subOrders";
import { CreditNoteValidationError, buildZugferdCreditNoteData } from "@/pdf/zugferd";
import { CreditNoteCreatePayload, CreditNoteUpdatePayload } from "@/schemas/orders";

// Shared by the API and the tools of the AI assistants.
// The callers check the permission of the user and parse the payload with its schema.

const tables = {
  entity: CreditNote,
  itemEntity: CreditNoteItem,
  itemForeignKey: "credit_note_id",
};

export function createCreditNote(payload: CreditNoteCreatePayload): Promise<CreditNote> {
  return insertWithItems(tables, payload, async (manager) => {
    await getReferencedInvoiceDocuments(
      manager,
      payload.order_id,
      payload.referenced_invoice_document_ids,
      ErrorCode.CREDIT_NOTE_INVOICE_NOT_FOUND,
    );
  });
}

export function updateCreditNote(
  id: number,
  payload: CreditNoteUpdatePayload,
): Promise<CreditNote> {
  return updateWithItems(tables, id, payload, async (manager, stored) => {
    if (payload.referenced_invoice_document_ids === undefined && payload.order_id === undefined) {
      return;
    }
    // Check the combined state: a new order must also hold the stored references.
    const ids = payload.referenced_invoice_document_ids ?? stored.referenced_invoice_document_ids;
    // Credit notes created before references were required may still have none.
    if (!ids?.length) return;
    await getReferencedInvoiceDocuments(
      manager,
      payload.order_id ?? stored.order_id,
      ids,
      ErrorCode.CREDIT_NOTE_INVOICE_NOT_FOUND,
    );
  });
}

/** Issues the credit note: its document is what the client receives. */
export async function createCreditNoteDocument(id: number): Promise<CreditNoteDocument> {
  const dataSource = getAppDataSource();
  const creditNote = await dataSource.manager.findOne(CreditNote, {
    where: { id },
    relations: { order: { client: true }, items: true },
  });
  if (!creditNote) {
    throw new ApiError(ErrorCode.ENTITY_NOT_FOUND);
  }

  const document = dataSource.manager.create(CreditNoteDocument, {
    ...copyOrderData(creditNote.order),
    id: await getNextDocumentId(
      dataSource.manager,
      DocumentKind.creditNote,
      creditNote.credit_date,
    ),
    credit_note_id: creditNote.id,
    credit_date: creditNote.credit_date,
  });

  try {
    await dataSource.transaction(async (transactionalEntityManager) => {
      const ids = creditNote.referenced_invoice_document_ids;
      if (!ids?.length) {
        throw new CreditNoteValidationError("At least one distinct invoice reference is required.");
      }
      const invoices = await getReferencedInvoiceDocuments(
        transactionalEntityManager,
        creditNote.order_id,
        ids,
        ErrorCode.CREDIT_NOTE_INVOICE_NOT_FOUND,
      );
      for (const invoice of invoices) {
        if (invoice.client_reverse_vat !== document.client_reverse_vat) {
          throw new CreditNoteValidationError("The invoice and credit note VAT categories differ.");
        }
      }
      const orderedInvoices = ids.map((id) => invoices.find((item) => item.id === id)!);
      document.invoice_references = orderedInvoices.map((invoice) => {
        return { invoice_document_id: invoice.id, invoice_date: invoice.invoice_date };
      });
      buildZugferdCreditNoteData({ ...document, items: creditNote.items });
      await transactionalEntityManager.insert(CreditNoteDocument, document);

      await transactionalEntityManager.insert(
        CreditNoteDocumentItem,
        copyItems(creditNote.items, { credit_note_document_id: document.id }),
      );
    });

    return document;
  } catch (error) {
    if (isSQLiteConstraintErrorOnColumn(error, "credit_note_document.credit_note_id")) {
      throw new ApiError(ErrorCode.DUPLICATE_DOCUMENT, 409);
    }
    throw error;
  }
}
