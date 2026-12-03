import { DocumentKind } from "@/global/types/appTypes";
import { AnyDocument } from "@/global/types/backendTypes";
import { renderMultiplePDF } from "@/pdf/renderPDF";
import { buildZugferdCreditNoteData, buildZugferdInvoiceData, embedZugferd } from "@/pdf/zugferd";

export async function renderSinglePDF(document: AnyDocument): Promise<Buffer> {
  if (document.kind === DocumentKind.invoice) {
    const invoice = buildZugferdInvoiceData(document.document);
    const pdf = await renderMultiplePDF([document], false);
    return embedZugferd(pdf, invoice, document.document.id);
  }
  if (document.kind === DocumentKind.creditNote && document.document.invoice_references != null) {
    const creditNoteData = buildZugferdCreditNoteData(document.document);
    const pdf = await renderMultiplePDF([document], false);
    return embedZugferd(pdf, creditNoteData, document.document.id);
  }
  return renderMultiplePDF([document], false);
}
