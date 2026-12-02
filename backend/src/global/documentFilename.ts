import { DocumentKind } from "@/global/types/appTypes";
import type { CreditNoteDocument } from "@/global/types/entities";

/**
 * @param isZugferdCreditNote Pass `false` only for legacy credit notes issued before the
 * ZUGFeRD feature, which remain visual-only PDFs without embedded XML.
 */
export function getDocumentPdfFilename(
  id: string,
  kind: DocumentKind,
  isZugferdCreditNote = true,
): string {
  return `${id}${kind === DocumentKind.invoice || (kind === DocumentKind.creditNote && isZugferdCreditNote) ? "_ZUGFeRD" : ""}.pdf`;
}

export function isZugferdCreditNote(document: unknown): document is CreditNoteDocument {
  return (
    document != null &&
    typeof document === "object" &&
    "credit_note_id" in document &&
    (document as CreditNoteDocument).invoice_references != null
  );
}
