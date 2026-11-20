import { COMPANY_NAME } from "@/config";
import { formatIsoDateString } from "@/global/helpers";
import { CreditNoteDocument } from "@/global/types/entities";
import {
  PdfFileData,
  appPageOptions,
  drawInformationTable,
  mmToPx,
  newPageCheck,
} from "@/pdf/renderHelpers";

export function setCreditNoteInformationTable(
  pdfFile: PDFKit.PDFDocument,
  document: CreditNoteDocument,
) {
  drawInformationTable(pdfFile, [
    ["Gutschriftsdatum:", formatIsoDateString(document.credit_date)],
    ["Kundennummer:", document.client_id],
    ["Gutschriftsnummer:", document.id],
  ]);
}

export const setInitialCreditNoteText = function setInitialCreditNoteText(
  pdfFile: PDFKit.PDFDocument,
) {
  pdfFile.font("OpenSans").fontSize(9).text("wir schreiben Ihnen den folgenden Betrag gut.");
};

export const setCreditNoteSubSumTableText = function setCreditNoteSubSumTableText(
  pdfFile: PDFKit.PDFDocument,
  pdfFileData: PdfFileData,
) {
  if (pdfFileData.totalPages === 1 && pdfFileData.currY < mmToPx(225))
    pdfFileData.currY = mmToPx(225);
  pdfFile.font("OpenSans");

  newPageCheck(pdfFile, pdfFileData.currY, pdfFile.currentLineHeight() * 3, pdfFileData);

  pdfFile
    .text(" ", appPageOptions.horizontalMargin, pdfFileData.currY)
    .text(
      "Der gutgeschriebene Betrag wird mit Ihrer nächsten Rechnung verrechnet oder auf Wunsch erstattet.",
    );
  pdfFileData.currY = pdfFile.y;

  newPageCheck(pdfFile, pdfFileData.currY, pdfFile.currentLineHeight() * 4, pdfFileData);

  pdfFile
    .text(" ", appPageOptions.horizontalMargin, pdfFileData.currY)
    .text("Mit freundlichen Grüßen")
    .moveDown()
    .text(COMPANY_NAME);
  pdfFileData.currY = pdfFile.y;
};
