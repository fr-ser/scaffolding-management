import express from "express";

import { checkPermissionMiddleware } from "@/authorization";
import { getAppDataSource } from "@/db";
import { InvoiceDocumentItem } from "@/db/entities/document_items";
import { InvoiceDocument } from "@/db/entities/documents";
import { Invoice } from "@/db/entities/invoice";
import { DocumentKind } from "@/global/types/appTypes";
import { ErrorCode, UserPermissions } from "@/global/types/backendTypes";
import { ApiError, isSQLiteConstraintErrorOnColumn } from "@/helpers/apiErrors";
import { copyItems, copyOrderData, getNextDocumentId } from "@/helpers/documents";
import { validateRequest } from "@/helpers/validateRequest";
import { createInvoice, updateInvoice } from "@/mutations/invoices";
import { buildZugferdInvoiceData, validateZugferdInvoiceData } from "@/pdf/zugferd";
import { createSubOrderRouter } from "@/routes/orders/subOrderRouter";
import {
  InvoiceCreatePayload,
  InvoiceUpdatePayload,
  invoiceCreatePayload,
  invoiceUpdatePayload,
} from "@/schemas/orders";

export const invoicesRouter = createSubOrderRouter({
  entity: Invoice,
  documentEntity: InvoiceDocument,
  documentForeignKey: "invoice_id",
});

invoicesRouter.post(
  "",
  [
    checkPermissionMiddleware(UserPermissions.SUB_ORDERS_EDIT),
    validateRequest({ body: invoiceCreatePayload }),
  ],
  async (req: express.Request, res: express.Response) => {
    res.json(await createInvoice(req.body as InvoiceCreatePayload));
  },
);

invoicesRouter.patch(
  "/:id",
  [
    checkPermissionMiddleware(UserPermissions.SUB_ORDERS_EDIT),
    validateRequest({ body: invoiceUpdatePayload }),
  ],
  async (req: express.Request, res: express.Response) => {
    const { id } = req.params as Record<string, string>;
    res.json(await updateInvoice(parseInt(id), req.body as InvoiceUpdatePayload));
  },
);

invoicesRouter.post(
  "/:id/documents",
  [checkPermissionMiddleware(UserPermissions.DOCUMENTS_EDIT)],
  async (req: express.Request, res: express.Response) => {
    const { id } = req.params as Record<string, string>;
    const dataSource = getAppDataSource();
    const invoice = await dataSource.manager.findOne(Invoice, {
      where: { id: parseInt(id) },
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
      });

      res.json(document);
    } catch (error) {
      if (isSQLiteConstraintErrorOnColumn(error, "invoice_document.invoice_id")) {
        throw new ApiError(ErrorCode.DUPLICATE_DOCUMENT, 409);
      }
      throw error;
    }
  },
);
