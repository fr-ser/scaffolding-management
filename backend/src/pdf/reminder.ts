import { COMPANY_NAME } from "@/config";
import { formatIsoDateString, formatNumber, getVatRate } from "@/global/helpers";
import {
  getInvoiceNetSum,
  getInvoiceTotals,
  getReminderTotals,
} from "@/global/invoiceCalculations";
import { OverdueNoticeDocument } from "@/global/types/entities";
import {
  PdfFileData,
  appPageOptions,
  drawEpcQrCode,
  drawInformationTable,
  mmToPx,
  newPageCheck,
} from "@/pdf/renderHelpers";

const rmdTParams: { [index: string]: number } = {
  c1x: appPageOptions.horizontalMargin,
  c2x: mmToPx(52), // invoice number
  c3x: mmToPx(85), // invoice date
  c4x: mmToPx(118), // payment due date
  c5x: mmToPx(142), // net
  c6x: mmToPx(168), // VAT
  c7x: appPageOptions.pageWidth - appPageOptions.horizontalMargin, // total
}; // table parameters for the reminder table

export function setReminderInformationTable(
  pdfFile: PDFKit.PDFDocument,
  document: OverdueNoticeDocument,
) {
  drawInformationTable(pdfFile, [
    ["Mahndatum:", formatIsoDateString(document.notice_date)],
    ["Kundennummer:", document.client_id],
    ["Belegnummer:", document.id],
  ]);
}

export function setInitialReminderText(
  pdfFile: PDFKit.PDFDocument,
  document: OverdueNoticeDocument,
) {
  pdfFile
    .font("OpenSans")
    .fontSize(9)
    .text("auf unsere u.a. Rechnung(en) haben wir noch keinen Zahlungseingang feststellen können.")
    .text(
      "Wir bitten Sie, die Regulierung nachzuholen und sehen dem Eingang Ihrer Zahlung entgegen.",
    )
    .text(
      "Sollten Sie zwischenzeitlich die Zahlung bereits geleistet haben, betrachten Sie dieses Schreiben bitte als gegenstandslos.",
    )
    .text(
      `Es wurden ihre Zahlungen bis zum ${formatIsoDateString(document.payments_until)} berücksichtigt.`,
    )
    .moveDown()
    .text("Bitte zahlen Sie bis spätestens: ", { continued: true })
    .font("OpenSans-Bold")
    .text(formatIsoDateString(document.payment_target))
    .font("OpenSans");
}

export function createRmdTable(
  pdfFile: PDFKit.PDFDocument,
  document: OverdueNoticeDocument,
  pdfFileData: PdfFileData,
) {
  const headerY = Math.max(mmToPx(107), pdfFile.y + 5);
  pdfFile
    .font("OpenSans-Bold")
    .fontSize(9)
    .text("Rechnungsnummer", rmdTParams.c1x, headerY, {
      width: rmdTParams.c2x - rmdTParams.c1x,
      align: "center",
    })
    .text("Rechnungsdatum", rmdTParams.c2x, headerY, {
      width: rmdTParams.c3x - rmdTParams.c2x,
      align: "center",
    })
    .text("Fälligkeitsdatum", rmdTParams.c3x, headerY, {
      width: rmdTParams.c4x - rmdTParams.c3x,
      align: "center",
    })
    .text("Netto", rmdTParams.c4x, headerY, {
      width: rmdTParams.c5x - rmdTParams.c4x,
      align: "center",
    })
    .text("USt.", rmdTParams.c5x, headerY, {
      width: rmdTParams.c6x - rmdTParams.c5x,
      align: "center",
    })
    .text("Gesamt", rmdTParams.c6x, headerY, {
      width: rmdTParams.c7x - rmdTParams.c6x,
      align: "center",
    });

  const headerLineY = Math.max(headerY + mmToPx(4), pdfFile.y + 2);
  pdfFile
    .lineWidth(1)
    .moveTo(rmdTParams.c1x, headerLineY)
    .lineTo(appPageOptions.pageWidth - appPageOptions.horizontalMargin, headerLineY)
    .stroke();

  pdfFileData.currY = headerLineY + 5;

  document.invoice_documents.forEach(function (invoice) {
    if (
      newPageCheck(
        pdfFile,
        pdfFileData.currY,
        pdfFile.heightOfString(invoice.id, { width: rmdTParams.c2x - rmdTParams.c1x }),
        pdfFileData,
      )
    ) {
      pdfFile
        .lineWidth(1)
        .strokeOpacity(0.5)
        .strokeColor([96, 125, 139])
        .moveTo(rmdTParams.c1x, pdfFileData.currY - 5)
        .lineTo(appPageOptions.pageWidth - appPageOptions.horizontalMargin, pdfFileData.currY - 5)
        .stroke();
    }

    const netSum = getInvoiceNetSum(invoice.items);
    const vatRate = invoice.client_reverse_vat
      ? 0
      : getVatRate({ isoDate: invoice.service_dates[0] });
    const totals = getInvoiceTotals(netSum, vatRate);

    pdfFile
      .font("OpenSans")
      .fontSize(9)
      .text(invoice.id, rmdTParams.c1x, pdfFileData.currY, {
        width: rmdTParams.c2x - rmdTParams.c1x,
        align: "center",
      })
      .text(formatIsoDateString(invoice.creation_date), rmdTParams.c2x, pdfFileData.currY, {
        width: rmdTParams.c3x - rmdTParams.c2x,
        align: "center",
      })
      .text(formatIsoDateString(invoice.payment_target), rmdTParams.c3x, pdfFileData.currY, {
        width: rmdTParams.c4x - rmdTParams.c3x,
        align: "center",
      })
      .text(formatNumber(netSum, { currency: true }), rmdTParams.c4x, pdfFileData.currY, {
        width: rmdTParams.c5x - rmdTParams.c4x,
        align: "center",
      })
      .text(
        invoice.client_reverse_vat ? "-" : formatNumber(totals.vat, { currency: true }),
        rmdTParams.c5x,
        pdfFileData.currY,
        {
          width: rmdTParams.c6x - rmdTParams.c5x,
          align: "center",
        },
      )
      .text(formatNumber(totals.gross, { currency: true }), rmdTParams.c6x, pdfFileData.currY, {
        width: rmdTParams.c7x - rmdTParams.c6x,
        align: "center",
      });

    pdfFile
      .lineWidth(1)
      .strokeOpacity(0.5)
      .strokeColor([96, 125, 139])
      .moveTo(rmdTParams.c1x, pdfFile.y + 1)
      .lineTo(appPageOptions.pageWidth - appPageOptions.horizontalMargin, pdfFile.y + 1)
      .stroke();

    pdfFileData.prevY = pdfFileData.currY;
    pdfFileData.currY = pdfFile.y + 5;

    for (let ii = 1; ii < 8; ii++) {
      const tempX = rmdTParams["c" + ii + "x"];

      pdfFile
        .lineWidth(1)
        .strokeOpacity(0.5)
        .strokeColor([96, 125, 139])
        .moveTo(tempX, pdfFileData.prevY - 5)
        .lineTo(tempX, pdfFileData.currY - 5)
        .stroke();
    }
  });
  pdfFile.y += 20;

  if (document.notice_costs > 0) {
    pdfFile.text(
      `Zzgl. Mahnkosten in Höhe von: ${formatNumber(document.notice_costs, { currency: true })}`,
      rmdTParams.c1x,
    );
  }
  if (document.default_interest != null) {
    pdfFile.text(
      `Zzgl. Verzugszinsen in Höhe von: ${formatNumber(document.default_interest, {
        currency: true,
      })}`,
      rmdTParams.c1x,
    );
  }

  pdfFileData.currY = pdfFile.y + 10;
}

export function setReminderSumTable(
  pdfFile: PDFKit.PDFDocument,
  document: OverdueNoticeDocument,
  pdfFileData: PdfFileData,
) {
  const prices = calculateReminderTotals(document);

  pdfFile
    .font("OpenSans")
    .text(
      formatNumber(prices.net, { currency: true }),
      appPageOptions.horizontalMargin,
      pdfFileData.currY,
      {
        width: mmToPx(60),
        align: "center",
      },
    )
    .text(
      formatNumber(prices.vat, { currency: true }),
      appPageOptions.horizontalMargin + mmToPx(60),
      pdfFileData.currY,
      {
        width: mmToPx(60),
        align: "center",
      },
    )
    .text(
      formatNumber(prices.amountDue, { currency: true }),
      appPageOptions.horizontalMargin + mmToPx(120),
      pdfFileData.currY,
      { width: mmToPx(60), align: "center" },
    );
}

export async function setReminderSubSumTableText(
  pdfFile: PDFKit.PDFDocument,
  document: OverdueNoticeDocument,
  pdfFileData: PdfFileData,
) {
  if (pdfFileData.totalPages === 1 && pdfFileData.currY < mmToPx(240))
    pdfFileData.currY = mmToPx(240);
  pdfFile.font("OpenSans").fontSize(10);

  newPageCheck(pdfFile, pdfFileData.currY, pdfFile.currentLineHeight() * 2, pdfFileData);

  pdfFile
    .text(" ", appPageOptions.horizontalMargin, pdfFileData.currY)
    .text("Überweisen Sie bitte den offenen Betrag auf das unten aufgeführte Geschäftskonto.");

  // EPC-QR Code
  const prices = calculateReminderTotals(document);

  await drawEpcQrCode(
    pdfFile,
    prices.amountDue,
    `${document.id} am ${formatIsoDateString(document.notice_date)}`,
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
}

function calculateReminderTotals(document: OverdueNoticeDocument) {
  const invoices = document.invoice_documents.map((invoice) => {
    const net = getInvoiceNetSum(invoice.items);
    const vatRate = invoice.client_reverse_vat
      ? 0
      : getVatRate({ isoDate: invoice.service_dates[0] });
    return getInvoiceTotals(net, vatRate);
  });
  return getReminderTotals(invoices, document.notice_costs, document.default_interest);
}
