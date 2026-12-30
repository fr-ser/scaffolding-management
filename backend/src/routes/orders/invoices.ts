import express from "express";

import { checkPermissionMiddleware } from "@/authorization";
import { InvoiceDocument } from "@/db/entities/documents";
import { Invoice } from "@/db/entities/invoice";
import { UserPermissions } from "@/global/types/backendTypes";
import { validateRequest } from "@/helpers/validateRequest";
import { createInvoice, createInvoiceDocument, updateInvoice } from "@/mutations/invoices";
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
    res.json(await createInvoiceDocument(parseInt(id)));
  },
);
