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
 * Credit notes and credit note documents reference invoice documents via JSON columns,
 * so there is no foreign key constraint to prevent deleting a referenced invoice document.
 */
async function isReferencedByCreditNote(
  manager: EntityManager,
  invoiceDocumentId: string,
): Promise<boolean> {
  const creditNoteReferences: unknown[] = await manager.query(
    `SELECT 1 FROM credit_note, json_each(credit_note.referenced_invoice_document_ids)
     WHERE json_each.value = ? LIMIT 1`,
    [invoiceDocumentId],
  );
  if (creditNoteReferences.length > 0) return true;

  const creditNoteDocumentReferences: unknown[] = await manager.query(
    `SELECT 1 FROM credit_note_document, json_each(credit_note_document.invoice_references)
     WHERE json_extract(json_each.value, '$.invoice_document_id') = ? LIMIT 1`,
    [invoiceDocumentId],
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

    if (await isReferencedByCreditNote(dataSource.manager, id)) {
      next(new ApiError(ErrorCode.FK_CONSTRAINT_CREDIT_NOTE));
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
