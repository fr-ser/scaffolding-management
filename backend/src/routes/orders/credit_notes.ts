import express from "express";

import { checkPermissionMiddleware } from "@/authorization";
import { CreditNote } from "@/db/entities/credit_note";
import { CreditNoteDocument } from "@/db/entities/documents";
import { UserPermissions } from "@/global/types/backendTypes";
import { validateRequest } from "@/helpers/validateRequest";
import {
  createCreditNote,
  createCreditNoteDocument,
  updateCreditNote,
} from "@/mutations/creditNotes";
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
    res.json(await createCreditNoteDocument(parseInt(id)));
  },
);
