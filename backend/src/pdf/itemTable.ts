import { formatNumber } from "@/global/helpers";
import { getInvoiceLineNet, getInvoiceTotals } from "@/global/invoiceCalculations";
import { ArticleKind } from "@/global/types/appTypes";
import { CreditNoteDocument, InvoiceDocument, OfferDocument } from "@/global/types/entities";
import { PdfFileData, appPageOptions, mmToPx, newPageCheck } from "@/pdf/renderHelpers";

const rightEdge = appPageOptions.pageWidth - appPageOptions.horizontalMargin;

const columns = [
  { title: "Bezeichnung", x: appPageOptions.horizontalMargin },
  { title: "Anzahl", x: mmToPx(90) },
  { title: "Einheit", x: mmToPx(105) },
  { title: "Preis", x: mmToPx(120) },
  { title: "Netto", x: mmToPx(135) },
  { title: "USt. %", x: mmToPx(150) },
  { title: "Ust.", x: mmToPx(162) },
  { title: "Gesamt", x: mmToPx(177) },
];
const columnEdges = [...columns.map(({ x }) => x), rightEdge];
const [descriptionX, amountX] = columnEdges;

/** Draws centered texts next to each other, starting with the given column. */
function drawCells(
  pdfFile: PDFKit.PDFDocument,
  texts: string[],
  options: { firstColumn: number; y: number },
) {
  texts.forEach((text, index) => {
    const column = options.firstColumn + index;
    pdfFile.text(text, columnEdges[column], options.y, {
      width: columnEdges[column + 1] - columnEdges[column],
      align: "center",
    });
  });
}

function drawGridLine(
  pdfFile: PDFKit.PDFDocument,
  from: [x: number, y: number],
  to: [x: number, y: number],
) {
  pdfFile
    .lineWidth(1)
    .strokeOpacity(0.5)
    .strokeColor([96, 125, 139])
    .moveTo(...from)
    .lineTo(...to)
    .stroke();
}

export function drawItemTable(
  pdfFile: PDFKit.PDFDocument,
  document: OfferDocument | InvoiceDocument | CreditNoteDocument,
  vatRate: number,
  pdfFileData: PdfFileData,
) {
  pdfFile.font("OpenSans-Bold").fontSize(9);
  drawCells(
    pdfFile,
    columns.map(({ title }) => title),
    { firstColumn: 0, y: mmToPx(90) },
  );

  const headerLineY = Math.max(mmToPx(94), pdfFile.y + 2);
  pdfFile.lineWidth(1).moveTo(descriptionX, headerLineY).lineTo(rightEdge, headerLineY).stroke();
  pdfFileData.currY = headerLineY + 5;

  for (const item of document.items) {
    const descriptionHeight = pdfFile.heightOfString(item.description, {
      width: amountX - descriptionX,
    });
    if (newPageCheck(pdfFile, pdfFileData.currY, descriptionHeight, pdfFileData)) {
      const y = pdfFileData.currY - 5;
      drawGridLine(pdfFile, [descriptionX, y], [rightEdge, y]);
    }

    pdfFile
      .font("OpenSans-Bold")
      .fontSize(9)
      .text(item.title, descriptionX + 2, pdfFileData.currY, {
        width: amountX - descriptionX - 2,
      })
      .font("OpenSans");

    // the title can have two lines
    const descriptionY = pdfFile.y + 1;

    if (
      item.kind === ArticleKind.item &&
      item.amount != null &&
      item.price != null &&
      item.unit != null
    ) {
      const net = getInvoiceLineNet(item.price, item.amount);
      const { vat, gross } = getInvoiceTotals(net, vatRate);
      drawCells(
        pdfFile,
        [
          formatNumber(item.amount),
          item.unit,
          formatNumber(item.price),
          formatNumber(net, { maxDecimals: 2 }),
          ...(document.client_reverse_vat
            ? ["-", "-", "-"]
            : [
                `${vatRate * 100}%`,
                formatNumber(vat, { maxDecimals: 2 }),
                formatNumber(gross, { maxDecimals: 2 }),
              ]),
        ],
        { firstColumn: 1, y: pdfFileData.currY },
      );
    }

    // must come last as this is the highest element
    pdfFile.text(item.description, descriptionX + 2, descriptionY, {
      width: amountX - descriptionX - 2,
    });

    const topY = pdfFileData.currY - 5;
    const bottomY = pdfFile.y;
    drawGridLine(pdfFile, [descriptionX, bottomY + 1], [rightEdge, bottomY + 1]);
    for (const x of columnEdges) drawGridLine(pdfFile, [x, topY], [x, bottomY]);

    pdfFileData.currY = bottomY + 5;
  }

  pdfFileData.currY += 10;
}
