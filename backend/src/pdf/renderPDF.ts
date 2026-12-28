import { once } from "node:events";

import PDFDocument from "pdfkit";

import { getCountryName, getVatRate, neverFunction } from "@/global/helpers";
import { DocumentKind, OverdueNoticeLevel } from "@/global/types/appTypes";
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
import { drawItemTable } from "@/pdf/itemTable";
import {
  setInitialOfferText,
  setOfferInformationTable,
  setOfferSubSumTableText,
} from "@/pdf/offer";
import { drawHeadersAndFooters } from "@/pdf/pageFrame";
import {
  createRmdTable,
  setInitialReminderText,
  setReminderInformationTable,
  setReminderSubSumTableText,
} from "@/pdf/reminder";
import {
  PdfFileData,
  mmToPx,
  pageOptions,
  registerPdfFonts,
  regularFont,
} from "@/pdf/renderHelpers";
import { drawSumTable } from "@/pdf/sumTable";

function getTitle({ kind, document }: AnyDocument): string {
  if (kind !== DocumentKind.overdueNotice) return kind;
  return document.notice_level === OverdueNoticeLevel.last
    ? "Letzte Mahnung vor Abgabe an Inkasso"
    : document.notice_level;
}

function drawRecipient(pdfFile: PDFKit.PDFDocument, { document }: AnyDocument) {
  pdfFile
    .font("OpenSans-Bold")
    .fontSize(10)
    .text("Empfänger", mmToPx(15), mmToPx(35))
    .text(
      document.client_company_name || document.client_first_name + " " + document.client_last_name,
    )
    .font("OpenSans")
    .text(document.client_street_and_number || "")
    .text(document.client_postal_code + " " + document.client_city);

  if (document.client_country && document.client_country !== "DE") {
    pdfFile.text(getCountryName(document.client_country));
  }
  if (document.client_vat_id) {
    pdfFile.text(`USt-IdNr.: ${document.client_vat_id}`);
  }
}

function drawTitleAndSalutation(pdfFile: PDFKit.PDFDocument, { document }: AnyDocument) {
  pdfFile
    .font("OpenSans-Bold")
    .fontSize(9)
    .text("BV: " + document.order_title, mmToPx(15), mmToPx(70));
  pdfFile
    .font("OpenSans")
    .fontSize(9)
    .text("Sehr geehrte Damen und Herren,", mmToPx(15), mmToPx(77));
}

async function renderDocument(pdfFile: PDFKit.PDFDocument, documentData: AnyDocument) {
  const pdfFileData: PdfFileData = { totalPages: 1, prevY: 0, currY: 0 };

  drawRecipient(pdfFile, documentData);

  // Every kind draws the same parts in the same order, with its own texts and tables.
  switch (documentData.kind) {
    case DocumentKind.offer: {
      const { document } = documentData;
      const vatRate = getVatRate(document.offer_date);
      setOfferInformationTable(pdfFile, document);
      drawTitleAndSalutation(pdfFile, documentData);
      setInitialOfferText(pdfFile);
      drawItemTable(pdfFile, document, vatRate, pdfFileData);
      drawSumTable(pdfFile, documentData, vatRate, pdfFileData);
      setOfferSubSumTableText(pdfFile, pdfFileData);
      break;
    }
    case DocumentKind.invoice: {
      const { document } = documentData;
      const vatRate = getVatRate(document.service_dates[0]);
      setInvoiceInformationTable(pdfFile, document);
      drawTitleAndSalutation(pdfFile, documentData);
      setInitialInvoiceText(pdfFile);
      drawItemTable(pdfFile, document, vatRate, pdfFileData);
      drawSumTable(pdfFile, documentData, vatRate, pdfFileData);
      await setInvoiceSubSumTableText(pdfFile, document, pdfFileData);
      break;
    }
    case DocumentKind.creditNote: {
      const { document } = documentData;
      const vatRate = getVatRate(document.credit_date);
      setCreditNoteInformationTable(pdfFile, document);
      drawTitleAndSalutation(pdfFile, documentData);
      setInitialCreditNoteText(pdfFile);
      drawItemTable(pdfFile, document, vatRate, pdfFileData);
      drawSumTable(pdfFile, documentData, vatRate, pdfFileData);
      setCreditNoteSubSumTableText(pdfFile, pdfFileData, document);
      break;
    }
    case DocumentKind.overdueNotice: {
      const { document } = documentData;
      setReminderInformationTable(pdfFile, document);
      drawTitleAndSalutation(pdfFile, documentData);
      setInitialReminderText(pdfFile, document);
      createRmdTable(pdfFile, document, pdfFileData);
      // its invoices can have different VAT rates, so it calculates the sums itself
      drawSumTable(pdfFile, documentData, 0, pdfFileData);
      await setReminderSubSumTableText(pdfFile, document, pdfFileData);
      break;
    }
    default:
      neverFunction(documentData);
  }

  drawHeadersAndFooters(pdfFile, getTitle(documentData), pdfFileData.totalPages);
  pdfFile.flushPages();
}

export async function renderMultiplePDF(documents: AnyDocument[]): Promise<Buffer> {
  const pdfFile = new PDFDocument({
    ...pageOptions,
    pdfVersion: "1.7",
    font: regularFont,
  });
  registerPdfFonts(pdfFile);

  const chunks: Buffer[] = [];
  pdfFile.on("data", (chunk: Buffer) => chunks.push(chunk));

  for (const [index, document] of documents.entries()) {
    if (index > 0) pdfFile.addPage(pageOptions);
    await renderDocument(pdfFile, document);
  }

  pdfFile.end();
  await once(pdfFile, "end");
  return Buffer.concat(chunks);
}
