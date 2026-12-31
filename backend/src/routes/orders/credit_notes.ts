import { CreditNote } from "@/db/entities/credit_note";
import { CreditNoteDocument } from "@/db/entities/documents";
import {
  createCreditNote,
  createCreditNoteDocument,
  updateCreditNote,
} from "@/mutations/creditNotes";
import { createSubOrderRouter } from "@/routes/orders/subOrderRouter";
import { creditNoteCreatePayload, creditNoteUpdatePayload } from "@/schemas/orders";

export const creditNotesRouter = createSubOrderRouter({
  entity: CreditNote,
  documentEntity: CreditNoteDocument,
  documentForeignKey: "credit_note_id",
  createSchema: creditNoteCreatePayload,
  updateSchema: creditNoteUpdatePayload,
  create: createCreditNote,
  update: updateCreditNote,
  createDocument: createCreditNoteDocument,
});
