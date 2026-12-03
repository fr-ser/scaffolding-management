import path from "path";
import PDFDocument from "pdfkit";

import {
  COMPANY_BANK_NAME,
  COMPANY_BIC,
  COMPANY_EMAIL,
  COMPANY_HOMEPAGE,
  COMPANY_IBAN,
  COMPANY_MOBILE_PHONE,
  COMPANY_NAME,
  COMPANY_PHONE,
  COMPANY_POSTAL_CODE_AND_CITY,
  COMPANY_STREET_AND_NUMBER,
  COMPANY_TAX_CODE,
  COMPANY_VAT_CODE,
  STATIC_FILE_ROOT,
} from "@/config";
import { formatNumber, getCountryName, getVatRate, neverFunction } from "@/global/helpers";
import {
  getInvoiceLineNet,
  getInvoiceNetSum,
  getInvoiceTotals,
} from "@/global/invoiceCalculations";
import { ArticleKind, DocumentKind, OverdueNoticeLevel } from "@/global/types/appTypes";
import { AnyDocument } from "@/global/types/backendTypes";
import {
  setCreditNoteInformationTable,
  setCreditNoteSubSumTableText,
  setInitialCreditNoteText,
} from "@/pdf/credit_note";
import {
  setInitialInvoiceText,
  setInvoiceInformationTable,
  setInvoiceSubSumTableText,
} from "@/pdf/invoice";
import {
  setInitialOfferText,
  setOfferInformationTable,
  setOfferSubSumTableText,
} from "@/pdf/offer";
import {
  createRmdTable,
  setInitialReminderText,
  setReminderInformationTable,
  setReminderSubSumTableText,
  setReminderSumTable,
} from "@/pdf/reminder";
import {
  PdfFileData,
  appPageOptions,
  mmToPx,
  newPageCheck,
  pageOptions,
  registerPdfFonts,
  regularFont,
} from "@/pdf/renderHelpers";

const createDocument = async function createDocument(
  pdfFile: PDFKit.PDFDocument,
  documentData: AnyDocument,
) {
  const tParams: { [index: string]: number } = {
    c1x: appPageOptions.horizontalMargin, // description
    c2x: mmToPx(90), // amount
    c3x: mmToPx(105), // unit
    c4x: mmToPx(120), // price
    c5x: mmToPx(135), // net
    c6x: mmToPx(150), // VAT %
    c7x: mmToPx(162), // VAT
    c8x: mmToPx(177), // total
    c9x: appPageOptions.pageWidth - appPageOptions.horizontalMargin,
  }; // table parameters

  const pdfFileData: PdfFileData = {
    totalPages: 1,
    prevY: 0,
    currY: 0,
  };

  let vatRate: number;

  if (documentData.kind === DocumentKind.invoice) {
    vatRate = getVatRate({ isoDate: documentData.document.service_dates[0] });
  } else if (documentData.kind === DocumentKind.offer) {
    vatRate = getVatRate({ isoDate: documentData.document.offer_date });
  } else if (documentData.kind === DocumentKind.creditNote) {
    vatRate = getVatRate({ isoDate: documentData.document.credit_date });
  } else vatRate = 0;

  function createHeaderAndFooter() {
    const range = pdfFile.bufferedPageRange();

    for (let ii = range.start; ii < range.start + range.count; ii++) {
      pdfFile.switchToPage(ii);

      pdfFile.image(path.join(STATIC_FILE_ROOT, "logo_pdf.png"), mmToPx(150), mmToPx(10), {
        width: mmToPx(35),
      });

      pdfFile.font("OpenSans-Bold").fontSize(8).text(COMPANY_NAME, mmToPx(15), mmToPx(10));

      pdfFile
        .font("OpenSans-Italic")
        .fontSize(8)
        .text(`${COMPANY_STREET_AND_NUMBER}, ${COMPANY_POSTAL_CODE_AND_CITY}`);

      let titelText: string;
      if (
        documentData.kind === DocumentKind.overdueNotice &&
        documentData.document.notice_level === OverdueNoticeLevel.last
      ) {
        titelText = "Letzte Mahnung vor Abgabe an Inkasso";
      } else if (documentData.kind === DocumentKind.overdueNotice) {
        titelText = documentData.document.notice_level;
      } else {
        titelText = documentData.kind;
      }
      pdfFile
        .font("OpenSans-Bold")
        .fontSize(14)
        .text(titelText, mmToPx(15), mmToPx(20))
        .font("OpenSans")
        .fontSize(8)
        .text(`Seite: ${ii - range.start + 1}/${pdfFileData.totalPages}`);

      pdfFile
        .lineWidth(2)
        .strokeColor("black")
        .strokeOpacity(1)
        .moveTo(mmToPx(15), appPageOptions.footerStart)
        .lineTo(
          appPageOptions.pageWidth - appPageOptions.horizontalMargin,
          appPageOptions.footerStart,
        )
        .stroke();

      pdfFile
        .font("OpenSans-Bold")
        .fontSize(8)
        .text(COMPANY_NAME, mmToPx(15), appPageOptions.footerStart + mmToPx(2))
        .font("OpenSans")
        .text(COMPANY_STREET_AND_NUMBER)
        .text(COMPANY_POSTAL_CODE_AND_CITY)
        .text(`St-Nr: ${COMPANY_TAX_CODE}`)
        .text(`USt-Id: ${COMPANY_VAT_CODE}`);

      pdfFile
        .font("OpenSans-Bold")
        .fontSize(8)
        .text("Kontaktinformation", mmToPx(85), appPageOptions.footerStart + mmToPx(2))
        .font("OpenSans")
        .text(`Phone: ${COMPANY_PHONE}`)
        .text(`Mobil: ${COMPANY_MOBILE_PHONE}`)
        .text(`E-Mail: ${COMPANY_EMAIL}`)
        .text(`Web: ${COMPANY_HOMEPAGE}`);

      pdfFile
        .font("OpenSans-Bold")
        .fontSize(8)
        .text("Bankverbindung", mmToPx(145), appPageOptions.footerStart + mmToPx(2));

      pdfFile
        .font("OpenSans-Bold")
        .fontSize(7.5)
        .text(" ", mmToPx(145), appPageOptions.footerStart + mmToPx(2))
        .font("OpenSans")
        .text(COMPANY_BANK_NAME)
        .text(`IBAN: ${COMPANY_IBAN}`)
        .text(`BIC: ${COMPANY_BIC}`);
    }
  }

  function createSubHeader() {
    pdfFile
      .font("OpenSans-Bold")
      .fontSize(10)
      .text("Empfänger", mmToPx(15), mmToPx(35))
      .text(
        documentData.document.client_company_name ||
          documentData.document.client_first_name + " " + documentData.document.client_last_name,
      )
      .font("OpenSans")
      .text(documentData.document.client_street_and_number || "")
      .text(documentData.document.client_postal_code + " " + documentData.document.client_city);

    if (documentData.document.client_country && documentData.document.client_country !== "DE") {
      pdfFile.text(getCountryName(documentData.document.client_country));
    }
    if (documentData.document.client_vat_id) {
      pdfFile.text(`USt-IdNr.: ${documentData.document.client_vat_id}`);
    }

    if (documentData.kind === DocumentKind.offer)
      setOfferInformationTable(pdfFile, documentData.document);
    else if (documentData.kind === DocumentKind.invoice)
      setInvoiceInformationTable(pdfFile, documentData.document);
    else if (documentData.kind === DocumentKind.overdueNotice)
      setReminderInformationTable(pdfFile, documentData.document);
    else if (documentData.kind === DocumentKind.creditNote)
      setCreditNoteInformationTable(pdfFile, documentData.document);
    else neverFunction(documentData);
  }

  function createTableTopText() {
    pdfFile
      .font("OpenSans-Bold")
      .fontSize(9)
      .text("BV: " + documentData.document.order_title, mmToPx(15), mmToPx(70));
    pdfFile
      .font("OpenSans")
      .fontSize(9)
      .text("Sehr geehrte Damen und Herren,", mmToPx(15), mmToPx(77));

    if (documentData.kind === DocumentKind.offer) setInitialOfferText(pdfFile);
    else if (documentData.kind === DocumentKind.invoice) setInitialInvoiceText(pdfFile);
    else if (documentData.kind === DocumentKind.overdueNotice)
      setInitialReminderText(pdfFile, documentData.document);
    else if (documentData.kind === DocumentKind.creditNote) setInitialCreditNoteText(pdfFile);
    else neverFunction(documentData);
  }

  function createOfferOrInvoiceTable() {
    pdfFile
      .font("OpenSans-Bold")
      .fontSize(9)
      .text("Bezeichnung", tParams.c1x, mmToPx(90), {
        width: tParams.c2x - tParams.c1x,
        align: "center",
      })
      .text("Anzahl", tParams.c2x, mmToPx(90), {
        width: tParams.c3x - tParams.c2x,
        align: "center",
      })
      .text("Einheit", tParams.c3x, mmToPx(90), {
        width: tParams.c4x - tParams.c3x,
        align: "center",
      })
      .text("Preis", tParams.c4x, mmToPx(90), {
        width: tParams.c5x - tParams.c4x,
        align: "center",
      })
      .text("Netto", tParams.c5x, mmToPx(90), {
        width: tParams.c6x - tParams.c5x,
        align: "center",
      })
      .text("USt. %", tParams.c6x, mmToPx(90), {
        width: tParams.c7x - tParams.c6x,
        align: "center",
      })
      .text("Ust.", tParams.c7x, mmToPx(90), {
        width: tParams.c8x - tParams.c7x,
        align: "center",
      })
      .text("Gesamt", tParams.c8x, mmToPx(90), {
        width: tParams.c9x - tParams.c8x,
        align: "center",
      });

    const headerLineY = Math.max(mmToPx(94), pdfFile.y + 2);
    pdfFile
      .lineWidth(1)
      .moveTo(tParams.c1x, headerLineY)
      .lineTo(appPageOptions.pageWidth - appPageOptions.horizontalMargin, headerLineY)
      .stroke();

    pdfFileData.currY = headerLineY + 5;

    if (
      documentData.kind !== DocumentKind.offer &&
      documentData.kind !== DocumentKind.invoice &&
      documentData.kind !== DocumentKind.creditNote
    ) {
      throw Error("Cannot generate article positions for this document type");
    }
    for (const item of documentData.document.items) {
      if (
        newPageCheck(
          pdfFile,
          pdfFileData.currY,
          pdfFile.heightOfString(item.description, {
            width: tParams.c2x - tParams.c1x,
          }),
          pdfFileData,
        )
      ) {
        pdfFile
          .lineWidth(1)
          .strokeOpacity(0.5)
          .strokeColor([96, 125, 139])
          .moveTo(tParams.c1x, pdfFileData.currY - 5)
          .lineTo(appPageOptions.pageWidth - appPageOptions.horizontalMargin, pdfFileData.currY - 5)
          .stroke();
      }

      pdfFile
        .font("OpenSans-Bold")
        .fontSize(9)
        .text(item.title, tParams.c1x + 2, pdfFileData.currY, {
          width: tParams.c2x - tParams.c1x - 2,
        })
        .font("OpenSans");

      // could be two lines, therefore save height
      const postHeadY = pdfFile.y + 1;

      if (
        item.kind === ArticleKind.item &&
        item.amount != null &&
        item.price != null &&
        item.unit != null
      ) {
        const isReverseVat = documentData.document.client_reverse_vat === true;
        const lineNet = getInvoiceLineNet(item.price, item.amount);
        const lineTotals = getInvoiceTotals(lineNet, vatRate);
        pdfFile
          .text(formatNumber(item.amount), tParams.c2x, pdfFileData.currY, {
            width: tParams.c3x - tParams.c2x,
            align: "center",
          })
          .text(item.unit, tParams.c3x, pdfFileData.currY, {
            width: tParams.c4x - tParams.c3x,
            align: "center",
          })
          .text(formatNumber(item.price), tParams.c4x, pdfFileData.currY, {
            width: tParams.c5x - tParams.c4x,
            align: "center",
          })
          .text(formatNumber(lineNet, { maxDecimals: 2 }), tParams.c5x, pdfFileData.currY, {
            width: tParams.c6x - tParams.c5x,
            align: "center",
          })
          .text(isReverseVat ? "-" : `${vatRate * 100}%`, tParams.c6x, pdfFileData.currY, {
            width: tParams.c7x - tParams.c6x,
            align: "center",
          })
          .text(
            isReverseVat ? "-" : formatNumber(lineTotals.vat, { maxDecimals: 2 }),
            tParams.c7x,
            pdfFileData.currY,
            {
              width: tParams.c8x - tParams.c7x,
              align: "center",
            },
          )
          .text(
            isReverseVat ? "-" : formatNumber(lineTotals.gross, { maxDecimals: 2 }),
            tParams.c8x,
            pdfFileData.currY,
            {
              width: tParams.c9x - tParams.c8x,
              align: "center",
            },
          );
      }
      // must come last as this is the highest element
      pdfFile.text(item.description, tParams.c1x + 2, postHeadY, {
        width: tParams.c2x - tParams.c1x - 2,
      });

      pdfFile
        .lineWidth(1)
        .strokeOpacity(0.5)
        .strokeColor([96, 125, 139])
        .moveTo(tParams.c1x, pdfFile.y + 1)
        .lineTo(appPageOptions.pageWidth - appPageOptions.horizontalMargin, pdfFile.y + 1)
        .stroke();

      pdfFileData.prevY = pdfFileData.currY;
      pdfFileData.currY = pdfFile.y + 5;

      for (let ii = 1; ii < 10; ii++) {
        const tempX = tParams["c" + ii + "x"];

        pdfFile
          .lineWidth(1)
          .strokeOpacity(0.5)
          .strokeColor([96, 125, 139])
          .moveTo(tempX, pdfFileData.prevY - 5)
          .lineTo(tempX, pdfFileData.currY - 5)
          .stroke();
      }
    }

    pdfFileData.currY += 10;
  }

  async function createTableBottomText() {
    const reverseChargeHeading = "Steuerschuldnerschaft des Leistungsempfängers (Reverse Charge)";
    const reverseChargeExplanation =
      documentData.kind === DocumentKind.creditNote
        ? "Die Gutschrift enthält keine Umsatzsteuer, da die Steuerschuldnerschaft auf den Leistungsempfänger übergeht."
        : "Die Rechnung enthält keine Umsatzsteuer, da die Steuerschuldnerschaft auf den Leistungsempfänger übergeht.";
    const showReverseChargeNotice =
      (documentData.kind === DocumentKind.invoice ||
        documentData.kind === DocumentKind.creditNote) &&
      documentData.document.client_reverse_vat;
    const noticeWidth = appPageOptions.pageWidth - 2 * appPageOptions.horizontalMargin;

    pdfFile.fontSize(10).font("OpenSans");
    const noticeHeight = showReverseChargeNotice
      ? pdfFile.heightOfString(reverseChargeHeading, { width: noticeWidth }) +
        pdfFile.heightOfString(reverseChargeExplanation, { width: noticeWidth })
      : 0;
    pdfFile.fontSize(10).font("OpenSans-Bold");

    newPageCheck(
      pdfFile,
      pdfFileData.currY,
      showReverseChargeNotice
        ? 15 + pdfFile.currentLineHeight() * 3 + noticeHeight
        : pdfFile.currentLineHeight() * 3.5,
      pdfFileData,
    );

    pdfFile
      .lineWidth(1)
      .moveTo(appPageOptions.horizontalMargin, pdfFileData.currY - 3)
      .lineTo(appPageOptions.pageWidth - appPageOptions.horizontalMargin, pdfFileData.currY - 3)
      .strokeColor("black")
      .strokeOpacity(1)
      .stroke();

    pdfFile
      .text("Netto", appPageOptions.horizontalMargin, pdfFileData.currY + 5, {
        width: mmToPx(60),
        align: "center",
      })
      .text("Umsatzsteuer", appPageOptions.horizontalMargin + mmToPx(60), pdfFileData.currY + 5, {
        width: mmToPx(60),
        align: "center",
      })
      .text("Brutto", appPageOptions.horizontalMargin + mmToPx(120), pdfFileData.currY + 5, {
        width: mmToPx(60),
        align: "center",
      });
    pdfFileData.prevY = pdfFileData.currY;
    const dividerY = pdfFile.y + 4;
    pdfFileData.currY = dividerY + 4;

    if (
      documentData.kind === DocumentKind.offer ||
      documentData.kind === DocumentKind.invoice ||
      documentData.kind === DocumentKind.creditNote
    ) {
      const isReverseVat = documentData.document.client_reverse_vat === true;
      const netSum = getInvoiceNetSum(documentData.document.items);
      const totals = getInvoiceTotals(netSum, vatRate);

      pdfFile
        .font("OpenSans")
        .text(
          formatNumber(netSum, { currency: true }),
          appPageOptions.horizontalMargin,
          pdfFileData.currY,
          {
            width: mmToPx(60),
            align: "center",
          },
        )
        .text(
          isReverseVat ? "-" : formatNumber(totals.vat, { currency: true }),
          appPageOptions.horizontalMargin + mmToPx(60),
          pdfFileData.currY,
          {
            width: mmToPx(60),
            align: "center",
          },
        )
        .text(
          isReverseVat ? "-" : formatNumber(totals.gross, { currency: true }),
          appPageOptions.horizontalMargin + mmToPx(120),
          pdfFileData.currY,
          { width: mmToPx(60), align: "center" },
        );
    } else setReminderSumTable(pdfFile, documentData.document, pdfFileData);

    pdfFileData.currY = pdfFile.y;

    pdfFile
      .lineWidth(1)
      .moveTo(appPageOptions.horizontalMargin, pdfFileData.currY + 3)
      .lineTo(appPageOptions.pageWidth - appPageOptions.horizontalMargin, pdfFileData.currY + 3)
      .strokeColor("black")
      .strokeOpacity(1)
      .stroke();

    pdfFile
      .lineWidth(1)
      .moveTo(appPageOptions.horizontalMargin, dividerY)
      .lineTo(appPageOptions.pageWidth - appPageOptions.horizontalMargin, dividerY)
      .stroke();

    pdfFile
      .lineWidth(1)
      .moveTo(appPageOptions.horizontalMargin, pdfFileData.prevY - 3)
      .lineTo(appPageOptions.horizontalMargin, pdfFileData.currY + 3)
      .stroke();

    pdfFile
      .lineWidth(1)
      .moveTo(appPageOptions.horizontalMargin + mmToPx(60), pdfFileData.prevY - 3)
      .lineTo(appPageOptions.horizontalMargin + mmToPx(60), pdfFileData.currY + 3)
      .stroke();

    pdfFile
      .lineWidth(1)
      .moveTo(appPageOptions.horizontalMargin + mmToPx(120), pdfFileData.prevY - 3)
      .lineTo(appPageOptions.horizontalMargin + mmToPx(120), pdfFileData.currY + 3)
      .stroke();

    pdfFile
      .lineWidth(1)
      .moveTo(appPageOptions.horizontalMargin + mmToPx(180), pdfFileData.prevY - 3)
      .lineTo(appPageOptions.horizontalMargin + mmToPx(180), pdfFileData.currY + 3)
      .stroke();

    if (showReverseChargeNotice) {
      pdfFile
        .font("OpenSans")
        .text(reverseChargeHeading, appPageOptions.horizontalMargin, pdfFileData.currY + 10, {
          width: noticeWidth,
        })
        .text(reverseChargeExplanation, { width: noticeWidth });
      pdfFileData.currY = pdfFile.y;
    }

    if (documentData.kind === DocumentKind.offer) setOfferSubSumTableText(pdfFile, pdfFileData);
    else if (documentData.kind === DocumentKind.invoice)
      await setInvoiceSubSumTableText(pdfFile, documentData.document, pdfFileData);
    else if (documentData.kind === DocumentKind.overdueNotice)
      await setReminderSubSumTableText(pdfFile, documentData.document, pdfFileData);
    else if (documentData.kind === DocumentKind.creditNote)
      setCreditNoteSubSumTableText(pdfFile, pdfFileData, documentData.document);
  }

  createSubHeader();
  createTableTopText();
  if (
    documentData.kind === DocumentKind.invoice ||
    documentData.kind === DocumentKind.offer ||
    documentData.kind === DocumentKind.creditNote
  ) {
    createOfferOrInvoiceTable();
  } else if (documentData.kind === DocumentKind.overdueNotice) {
    createRmdTable(pdfFile, documentData.document, pdfFileData);
  }
  await createTableBottomText();
  createHeaderAndFooter();

  pdfFile.flushPages();
};

/**
 * @param asBase64 return the PDF as a base64 string. Useful for emails
 */
export function renderMultiplePDF(documents: AnyDocument[], asBase64?: false): Promise<Buffer>;
export function renderMultiplePDF(documents: AnyDocument[], asBase64?: true): Promise<string>;
export function renderMultiplePDF(
  documents: AnyDocument[],
  asBase64: boolean = false,
): Promise<Buffer | string> {
  return new Promise((resolve, reject) => {
    // We use an async IIFE here to avoid the 'no-async-promise-executor' linting error
    // while still allowing the use of 'await' for PDF generation logic.
    (async () => {
      try {
        // Create a document
        const pdfFile = new PDFDocument({
          ...pageOptions,
          pdfVersion: "1.7",
          font: regularFont,
        });
        registerPdfFonts(pdfFile);

        const bufferArr: Array<Buffer> = [];
        pdfFile.on("data", (chunk: Buffer) => {
          bufferArr.push(chunk);
        });

        pdfFile.on("end", () => {
          const tempBuffer = Buffer.concat(bufferArr);
          if (asBase64) resolve(tempBuffer.toString("base64"));
          else resolve(tempBuffer);
        });

        for (const [index, item] of documents.entries()) {
          if (index > 0) pdfFile.addPage(pageOptions);

          await createDocument(pdfFile, item);

          // Finalize PDF file
          if (index === documents.length - 1) pdfFile.end();
        }
      } catch (err) {
        reject(err);
      }
    })();
  });
}
