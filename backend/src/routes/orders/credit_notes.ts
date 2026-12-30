import express from "express";
import { In } from "typeorm";

import { checkPermissionMiddleware } from "@/authorization";
import { getAppDataSource } from "@/db";
import { CreditNote } from "@/db/entities/credit_note";
import { CreditNoteDocumentItem } from "@/db/entities/document_items";
import { CreditNoteDocument, InvoiceDocument } from "@/db/entities/documents";
import { DocumentKind } from "@/global/types/appTypes";
import { ErrorCode, UserPermissions } from "@/global/types/backendTypes";
import { ApiError } from "@/helpers/apiErrors";
import { copyItems, copyOrderData, getNextDocumentId } from "@/helpers/documents";
import { validateRequest } from "@/helpers/validateRequest";
import { createCreditNote, updateCreditNote } from "@/mutations/creditNotes";
import { CreditNoteValidationError, buildZugferdCreditNoteData } from "@/pdf/zugferd";
import { createSubOrderRouter } from "@/routes/orders/subOrderRouter";
import {
  CreditNoteCreatePayload,
  CreditNoteUpdatePayload,
  creditNoteCreatePayload,
  creditNoteUpdatePayload,
} from "@/schemas/orders";

export const creditNotesRouter = createSubOrderRouter({
  entity: CreditNote,
  documentEntity: CreditNoteDocument,
  documentForeignKey: "credit_note_id",
});

creditNotesRouter.post(
  "",
  [
    checkPermissionMiddleware(UserPermissions.SUB_ORDERS_EDIT),
    validateRequest({ body: creditNoteCreatePayload }),
  ],
  async (req: express.Request, res: express.Response) => {
    res.json(await createCreditNote(req.body as CreditNoteCreatePayload));
  },
);

creditNotesRouter.patch(
  "/:id",
  [
    checkPermissionMiddleware(UserPermissions.SUB_ORDERS_EDIT),
    validateRequest({ body: creditNoteUpdatePayload }),
  ],
  async (req: express.Request, res: express.Response) => {
    const { id } = req.params as Record<string, string>;
    res.json(await updateCreditNote(parseInt(id), req.body as CreditNoteUpdatePayload));
  },
);

creditNotesRouter.post(
  "/:id/documents",
  [checkPermissionMiddleware(UserPermissions.DOCUMENTS_EDIT)],
  async (req: express.Request, res: express.Response) => {
    const { id } = req.params as Record<string, string>;
    const dataSource = getAppDataSource();
    const creditNote = await dataSource.manager.findOne(CreditNote, {
      where: { id: parseInt(id) },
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

    await dataSource.transaction(async (transactionalEntityManager) => {
      const ids = creditNote.referenced_invoice_document_ids;
      if (!ids?.length) {
        throw new CreditNoteValidationError("At least one distinct invoice reference is required.");
      }
      const invoices = await transactionalEntityManager.find(InvoiceDocument, {
        where: { id: In(ids), order_id: creditNote.order_id },
      });
      if (invoices.length !== ids.length) {
        throw new ApiError(
          ErrorCode.CREDIT_NOTE_INVOICE_NOT_FOUND,
          400,
          "Referenced invoices must exist on the same order.",
        );
      }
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

    res.json(document);
  },
);
