import express from "express";
import { EntityManager, In } from "typeorm";

import { checkPermissionMiddleware } from "@/authorization";
import { getAppDataSource } from "@/db";
import { CreditNote } from "@/db/entities/credit_note";
import { CreditNoteDocumentItem } from "@/db/entities/document_items";
import { CreditNoteDocument, InvoiceDocument } from "@/db/entities/documents";
import { CreditNoteItem } from "@/db/entities/order_items";
import { DocumentKind } from "@/global/types/appTypes";
import { ErrorCode, UserPermissions } from "@/global/types/backendTypes";
import { ApiError } from "@/helpers/apiErrors";
import { copyItems, copyOrderData, getNextDocumentId } from "@/helpers/documents";
import { validateRequest } from "@/helpers/validateRequest";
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

creditNotesRouter.post(
  "",
  [
    checkPermissionMiddleware(UserPermissions.SUB_ORDERS_EDIT),
    validateRequest({ body: creditNoteCreatePayload }),
  ],
  async (req: express.Request, res: express.Response) => {
    const dataSource = getAppDataSource();
    const payload = req.body as CreditNoteCreatePayload;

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

    res.json(creditNote);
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
    const creditNoteId = parseInt(id);
    const payload = req.body as CreditNoteUpdatePayload;
    const dataSource = getAppDataSource();

    const creditNoteWithoutItems = { ...payload, items: undefined, id: creditNoteId };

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
          id: creditNoteId,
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
        payload.items.map((item) => ({ ...item, credit_note_id: creditNoteId })),
      );
    });

    const creditNote = await dataSource.manager.findOne(CreditNote, {
      where: { id: creditNoteId },
    });

    if (creditNote == null) throw new ApiError(ErrorCode.ENTITY_NOT_FOUND);
    res.json(creditNote);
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
