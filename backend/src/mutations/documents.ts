import { DeleteResult, EntityManager } from "typeorm";

import { getAppDataSource } from "@/db";
import { InvoiceDocument } from "@/db/entities/documents";
import { OverdueNotice } from "@/db/entities/overdue_notice";
import { DocumentKind } from "@/global/types/appTypes";
import { ErrorCode } from "@/global/types/backendTypes";
import { ApiError, isSQLiteConstraintError } from "@/helpers/apiErrors";
import { documentTables } from "@/helpers/documents";

// Shared by the API and the tools of the AI assistants.
// The callers check the permission of the user.

/**
 * Credit note documents reference invoice documents via a JSON column,
 * so there is no foreign key constraint to prevent deleting a referenced invoice document.
 * References from credit notes (without a document) do not block deletion: they are
 * validated when the credit note document is created.
 */
async function isReferencedByCreditNoteDocument(
  manager: EntityManager,
  invoiceDocument: InvoiceDocument,
): Promise<boolean> {
  // Credit note documents can only reference invoice documents of the same order.
  const creditNoteDocumentReferences: unknown[] = await manager.query(
    `SELECT 1 FROM credit_note_document, json_each(credit_note_document.invoice_references)
     WHERE credit_note_document.order_id = ?
       AND json_extract(json_each.value, '$.invoice_document_id') = ? LIMIT 1`,
    [invoiceDocument.order_id, invoiceDocument.id],
  );
  return creditNoteDocumentReferences.length > 0;
}

async function deleteInvoiceDocument(id: string): Promise<DeleteResult> {
  const { manager } = getAppDataSource();

  const document = await manager.findOneBy(InvoiceDocument, { id });
  if (!document) throw new ApiError(ErrorCode.ENTITY_NOT_FOUND);
  if (await isReferencedByCreditNoteDocument(manager, document)) {
    throw new ApiError(ErrorCode.FK_CONSTRAINT_CREDIT_NOTE_DOCUMENT);
  }

  try {
    return await manager.delete(InvoiceDocument, { id });
  } catch (error) {
    if (!isSQLiteConstraintError(error)) throw error;

    const overdueNoticeCount = await manager.countBy(OverdueNotice, { invoice_documents: { id } });
    if (overdueNoticeCount > 0) throw new ApiError(ErrorCode.FK_CONSTRAINT_OVERDUE_NOTICE);
    throw error;
  }
}

/** Deletes an issued document, but not the offer, invoice, credit note or overdue notice it was issued from. */
export async function deleteDocument(kind: DocumentKind, id: string): Promise<DeleteResult> {
  const result =
    kind === DocumentKind.invoice
      ? await deleteInvoiceDocument(id)
      : await getAppDataSource().manager.delete(documentTables[kind].entity, { id });
  if (!result.affected) throw new ApiError(ErrorCode.ENTITY_NOT_FOUND);
  return result;
}
