import path from "path";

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
import { appPageOptions, mmToPx } from "@/pdf/renderHelpers";

/** Draws the header and footer on all buffered pages, which are those of the current document. */
export function drawHeadersAndFooters(
  pdfFile: PDFKit.PDFDocument,
  title: string,
  totalPages: number,
) {
  const range = pdfFile.bufferedPageRange();

  for (let ii = range.start; ii < range.start + range.count; ii++) {
    pdfFile.switchToPage(ii);
    drawHeader(pdfFile, title, `Seite: ${ii - range.start + 1}/${totalPages}`);
    drawFooter(pdfFile);
  }
}

function drawHeader(pdfFile: PDFKit.PDFDocument, title: string, pageText: string) {
  pdfFile.image(path.join(STATIC_FILE_ROOT, "logo_pdf.png"), mmToPx(150), mmToPx(10), {
    width: mmToPx(35),
  });

  pdfFile.font("OpenSans-Bold").fontSize(8).text(COMPANY_NAME, mmToPx(15), mmToPx(10));

  pdfFile
    .font("OpenSans-Italic")
    .fontSize(8)
    .text(`${COMPANY_STREET_AND_NUMBER}, ${COMPANY_POSTAL_CODE_AND_CITY}`);

  pdfFile
    .font("OpenSans-Bold")
    .fontSize(14)
    .text(title, mmToPx(15), mmToPx(20))
    .font("OpenSans")
    .fontSize(8)
    .text(pageText);
}

function drawFooter(pdfFile: PDFKit.PDFDocument) {
  pdfFile
    .lineWidth(2)
    .strokeColor("black")
    .strokeOpacity(1)
    .moveTo(mmToPx(15), appPageOptions.footerStart)
    .lineTo(appPageOptions.pageWidth - appPageOptions.horizontalMargin, appPageOptions.footerStart)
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
