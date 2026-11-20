import { COMPANY_NAME } from "@/config";
import { formatIsoDateString, formatNumber, getVatRate } from "@/global/helpers";
import { getInvoiceNetSum, getInvoiceTotals } from "@/global/invoiceCalculations";
import { InvoiceDocument } from "@/global/types/entities";
import {
  PdfFileData,
  appPageOptions,
  drawEpcQrCode,
  drawInformationTable,
  mmToPx,
  newPageCheck,
} from "@/pdf/renderHelpers";

export function setInvoiceInformationTable(pdfFile: PDFKit.PDFDocument, document: InvoiceDocument) {
  drawInformationTable(pdfFile, [
    ["Rechnungsdatum:", formatIsoDateString(document.invoice_date)],
    ["Kundennummer:", document.client_id],
    ["Rechnungsnummer:", document.id],
  ]);
}

export const setInitialInvoiceText = function setInitialInvoiceText(pdfFile: PDFKit.PDFDocument) {
  pdfFile
    .font("OpenSans")
    .fontSize(9)
    .text("vielen Dank für Ihren Auftrag, den wir wie folgt in Rechnung stellen.");
};

export const setInvoiceSubSumTableText = async function setInvoiceSubSumTableText(
  pdfFile: PDFKit.PDFDocument,
  document: InvoiceDocument,
  pdfFileData: PdfFileData,
) {
  if (pdfFileData.totalPages === 1 && pdfFileData.currY < mmToPx(209))
    pdfFileData.currY = mmToPx(209);
  pdfFile.font("OpenSans").fontSize(10);

  newPageCheck(pdfFile, pdfFileData.currY, pdfFile.currentLineHeight() * 3, pdfFileData);

  pdfFile
    .text(" ", appPageOptions.horizontalMargin, pdfFileData.currY)
    .text("Überweisen Sie bitte den offenen Betrag auf das unten aufgeführte Geschäftskonto.")
    .text("Sie sind verpflichtet, die Rechnung zu Steuerzwecken zwei Jahre lang aufzubewahren.");
  pdfFileData.currY = pdfFile.y;

  const getLeistungsDatumString = function getLeistungsDatumString(datArr: Array<string>): string {
    return datArr
      .map((item) => {
        return formatIsoDateString(item);
      })
      .join(", ");
  };

  newPageCheck(pdfFile, pdfFileData.currY, pdfFile.currentLineHeight() * 4, pdfFileData);

  pdfFile
    .text(" ", appPageOptions.horizontalMargin, pdfFileData.currY)
    .text(
      `Die aufgeführten Arbeiten wurden am ${getLeistungsDatumString(document.service_dates)} ausgeführt.`,
    )
    .text(
      `Zahlungsziel: Bitte zahlen Sie bis zum ${formatIsoDateString(document.payment_target)} ohne Abzug.`,
    );
  if (document.can_have_cash_discount) {
    pdfFile.text(
      `Sofern Sie innerhalb von ${document.discount_duration} Tagen zahlen, sind Sie zu einem Abzug` +
        ` von ${formatNumber(document.discount_percentage)}% berechtigt.`,
    );
  }

  // EPC-QR Code
  const netSum = getInvoiceNetSum(document.items);
  const vatRate = getVatRate({ isoDate: document.service_dates[0] });
  const grossSum = getInvoiceTotals(netSum, document.client_reverse_vat ? 0 : vatRate).gross;
  await drawEpcQrCode(
    pdfFile,
    grossSum,
    `${document.id} am ${formatIsoDateString(document.invoice_date)}`,
    appPageOptions.pageWidth - appPageOptions.horizontalMargin - mmToPx(25),
    pdfFileData.currY,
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
