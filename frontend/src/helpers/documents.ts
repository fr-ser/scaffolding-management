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
