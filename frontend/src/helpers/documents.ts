import { neverFunction } from "@/global/helpers";
import { DocumentKind } from "@/global/types/appTypes";
import type {
  CreditNoteDocument,
  InvoiceDocument,
  OfferDocument,
  OverdueNoticeDocument,
} from "@/global/types/entities";

export type AnyDocument =
  OfferDocument | OverdueNoticeDocument | InvoiceDocument | CreditNoteDocument;

export function getDocumentType(doc: AnyDocument) {
  if ("offer_id" in doc) {
    return DocumentKind.offer;
  } else if ("overdue_notice_id" in doc) {
    return DocumentKind.overdueNotice;
  } else if ("invoice_id" in doc) {
    return DocumentKind.invoice;
  } else if ("credit_note_id" in doc) {
    return DocumentKind.creditNote;
  } else return neverFunction(doc);
}

/** The date printed on the document. */
export function getDocumentDate(doc: AnyDocument) {
  if ("offer_id" in doc) {
    return doc.offer_date;
  } else if ("overdue_notice_id" in doc) {
    return doc.notice_date;
  } else if ("invoice_id" in doc) {
    return doc.invoice_date;
  } else if ("credit_note_id" in doc) {
    return doc.credit_date;
  } else return neverFunction(doc);
}

/** The company or, for a private client, the name. */
export function getDocumentClientName(doc: AnyDocument) {
  return (
    doc.client_company_name ||
    [doc.client_first_name, doc.client_last_name].filter(Boolean).join(" ")
  );
}

/**
 * The document that was issued last: an offer can have several.
 * Their numbers do not tell, as the number of a deleted document is used again.
 */
export function getLatestDocument(
  documents: Pick<AnyDocument, "id" | "created_at">[] = [],
): Pick<AnyDocument, "id"> | undefined {
  return [...documents].sort((a, b) => b.created_at - a.created_at)[0];
}
