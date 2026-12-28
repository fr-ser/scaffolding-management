import { formatNumber } from "@/global/helpers";
import { getInvoiceNetSum, getInvoiceTotals } from "@/global/invoiceCalculations";
import { DocumentKind } from "@/global/types/appTypes";
import { AnyDocument } from "@/global/types/backendTypes";
import { setReminderSumTable } from "@/pdf/reminder";
import { PdfFileData, appPageOptions, mmToPx, newPageCheck } from "@/pdf/renderHelpers";

const leftEdge = appPageOptions.horizontalMargin;
const rightEdge = appPageOptions.pageWidth - appPageOptions.horizontalMargin;
const columnWidth = mmToPx(60);

function getReverseChargeNotice(documentData: AnyDocument) {
  if (
    (documentData.kind !== DocumentKind.invoice && documentData.kind !== DocumentKind.creditNote) ||
    !documentData.document.client_reverse_vat
  ) {
    return undefined;
  }
  return {
    heading: "Steuerschuldnerschaft des Leistungsempfängers (Reverse Charge)",
    explanation: `Die ${documentData.kind} enthält keine Umsatzsteuer, da die Steuerschuldnerschaft auf den Leistungsempfänger übergeht.`,
  };
}

function drawCells(pdfFile: PDFKit.PDFDocument, texts: string[], y: number) {
  texts.forEach((text, index) => {
    pdfFile.text(text, leftEdge + index * columnWidth, y, { width: columnWidth, align: "center" });
  });
}

/** Draws the net, VAT and gross sums, followed by the reverse charge notice if it applies. */
export function drawSumTable(
  pdfFile: PDFKit.PDFDocument,
  documentData: AnyDocument,
  vatRate: number,
  pdfFileData: PdfFileData,
) {
  const notice = getReverseChargeNotice(documentData);
  const width = rightEdge - leftEdge;

  pdfFile.fontSize(10).font("OpenSans");
  const noticeHeight = notice
    ? pdfFile.heightOfString(notice.heading, { width }) +
      pdfFile.heightOfString(notice.explanation, { width })
    : 0;
  pdfFile.fontSize(10).font("OpenSans-Bold");

  newPageCheck(
    pdfFile,
    pdfFileData.currY,
    notice
      ? 15 + pdfFile.currentLineHeight() * 3 + noticeHeight
      : pdfFile.currentLineHeight() * 3.5,
    pdfFileData,
  );

  const topY = pdfFileData.currY - 3;
  pdfFile
    .lineWidth(1)
    .moveTo(leftEdge, topY)
    .lineTo(rightEdge, topY)
    .strokeColor("black")
    .strokeOpacity(1)
    .stroke();

  drawCells(pdfFile, ["Netto", "Umsatzsteuer", "Brutto"], pdfFileData.currY + 5);
  const dividerY = pdfFile.y + 4;
  pdfFileData.currY = dividerY + 4;

  if (documentData.kind === DocumentKind.overdueNotice) {
    setReminderSumTable(pdfFile, documentData.document, pdfFileData);
  } else {
    const { items, client_reverse_vat: isReverseVat } = documentData.document;
    const net = getInvoiceNetSum(items);
    const { vat, gross } = getInvoiceTotals(net, vatRate);
    pdfFile.font("OpenSans");
    drawCells(
      pdfFile,
      [
        formatNumber(net, { currency: true }),
        isReverseVat ? "-" : formatNumber(vat, { currency: true }),
        isReverseVat ? "-" : formatNumber(gross, { currency: true }),
      ],
      pdfFileData.currY,
    );
  }

  pdfFileData.currY = pdfFile.y;
  const bottomY = pdfFileData.currY + 3;

  pdfFile
    .lineWidth(1)
    .moveTo(leftEdge, bottomY)
    .lineTo(rightEdge, bottomY)
    .strokeColor("black")
    .strokeOpacity(1)
    .stroke();
  pdfFile.lineWidth(1).moveTo(leftEdge, dividerY).lineTo(rightEdge, dividerY).stroke();
  for (let column = 0; column <= 3; column++) {
    const x = leftEdge + column * columnWidth;
    pdfFile.lineWidth(1).moveTo(x, topY).lineTo(x, bottomY).stroke();
  }

  if (notice) {
    pdfFile
      .font("OpenSans")
      .text(notice.heading, leftEdge, pdfFileData.currY + 10, { width })
      .text(notice.explanation, { width });
    pdfFileData.currY = pdfFile.y;
  }
}
