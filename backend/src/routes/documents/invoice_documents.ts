import express from "express";
import { EntityManager } from "typeorm";

import { checkPermissionMiddleware } from "@/authorization";
import { getAppDataSource } from "@/db";
import { InvoiceDocument } from "@/db/entities/documents";
import { OverdueNotice } from "@/db/entities/overdue_notice";
import { ErrorCode, UserPermissions } from "@/global/types/backendTypes";
import { ApiError, isSQLiteConstraintError } from "@/helpers/apiErrors";

export const invoiceDocumentsRouter = express.Router();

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

invoiceDocumentsRouter.get(
  "/:id",
  [checkPermissionMiddleware(UserPermissions.DOCUMENTS_VIEW)],
  async (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const { id } = req.params as Record<string, string>;
    const dataSource = getAppDataSource();
    const document = await dataSource.manager.findOne(InvoiceDocument, {
      relations: { items: true },
      where: { id },
    });

    if (!document) next(new ApiError(ErrorCode.ENTITY_NOT_FOUND));
    else res.json(document);
  },
);

invoiceDocumentsRouter.delete(
  "/:id",
  [checkPermissionMiddleware(UserPermissions.DOCUMENTS_EDIT)],
  async (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const { id } = req.params as Record<string, string>;
    const dataSource = getAppDataSource();

    const document = await dataSource.manager.findOne(InvoiceDocument, {
      relations: { items: true },
      where: { id },
    });

    if (!document) {
      next(new ApiError(ErrorCode.ENTITY_NOT_FOUND));
      return;
    }

    if (await isReferencedByCreditNoteDocument(dataSource.manager, document)) {
      next(new ApiError(ErrorCode.FK_CONSTRAINT_CREDIT_NOTE_DOCUMENT));
      return;
    }

    try {
      res.json(await dataSource.manager.delete(InvoiceDocument, { id }));
    } catch (error) {
      if (!isSQLiteConstraintError(error)) {
        next(error);
        return;
      }

      const overdueNoticeCount = await dataSource.manager.countBy(OverdueNotice, {
        invoice_documents: { id },
      });
      if (overdueNoticeCount > 0) {
        next(new ApiError(ErrorCode.FK_CONSTRAINT_OVERDUE_NOTICE));
        return;
      }

      next(error);
    }
  },
);
