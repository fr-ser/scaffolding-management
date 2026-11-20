import { PDFDocument as ParsedPDF } from "@cantoo/pdf-lib";
import PDFDocument from "pdfkit";
import { expect, test, vi } from "vitest";

import { ArticleKind, DocumentKind } from "@/global/types/appTypes";
import { createRmdTable, setInitialReminderText } from "@/pdf/reminder";
import {
  appPageOptions,
  drawInformationTable,
  mmToPx,
  pageOptions,
  registerPdfFonts,
  regularFont,
} from "@/pdf/renderHelpers";
import { renderMultiplePDF } from "@/pdf/renderPDF";
import { getInvoiceDocument, getOverdueNoticeDocument } from "@/tests/factories";

const boldFont = require.resolve("@fontsource/open-sans/files/open-sans-latin-700-normal.woff");

const informationTableCases: { rows: [string, string][] }[] = [
  {
    rows: [
      ["Invoice date:", "12.12.1994"],
      ["Customer number:", "client_id"],
      ["Invoice number:", "document_id"],
    ],
  },
  {
    rows: [
      ["Offer date:", "12.12.1994"],
      ["Customer number:", "client_id"],
      ["Offer number:", "document_id"],
      ["Valid until:", "12.12.1995"],
    ],
  },
  {
    rows: [
      ["Invoice date:", "12.12.1994"],
      ["Customer number:", "client_id"],
      ["Invoice number:", "a long document identifier that wraps"],
    ],
  },
];

test.each(informationTableCases)(
  "information table aligns rows and centers them between rules",
  ({ rows }) => {
    const pdf = new PDFDocument({ ...pageOptions, font: regularFont });
    registerPdfFonts(pdf);
    const text = vi.spyOn(pdf, "text");
    const moveTo = vi.spyOn(pdf, "moveTo");
    try {
      drawInformationTable(pdf, rows);
      const calls: unknown[][] = text.mock.calls;
      const positions = rows.map(([label, value]) => {
        const labelY = calls.find((call) => call[0] === label)?.[2];
        const valueY = calls.find((call) => call[0] === value)?.[2];
        expect(labelY).toBe(valueY);
        if (typeof labelY !== "number") throw new Error("Missing row position");
        return labelY;
      });
      const first = positions[0];
      const last = positions.at(-1);
      if (first === undefined || last === undefined) throw new Error("Missing rows");
      const bottom = moveTo.mock.calls[1][1];
      const [label, value] = rows[rows.length - 1];
      const lastHeight = Math.max(
        pdf.heightOfString(label, { width: mmToPx(35) }),
        pdf.heightOfString(value, { width: mmToPx(25) }),
      );
      expect(first - mmToPx(38)).toBeCloseTo(bottom - (last + lastHeight));
      expect(first).toBeGreaterThan(mmToPx(38));
    } finally {
      pdf.end();
    }
  },
);

test.each([
  [false, false],
  [false, true],
  [true, false],
  [true, true],
])(
  "short invoice fits on one page (reverse charge: %s, discount: %s)",
  async (reverse, discount) => {
    const document = await getInvoiceDocument({
      client_reverse_vat: reverse,
      client_country: reverse ? "AT" : "DE",
      client_vat_id: reverse ? "ATU12345" : undefined,
      can_have_cash_discount: discount,
      discount_duration: 7,
      discount_percentage: 2,
    });
    const buffer = await renderMultiplePDF([{ kind: DocumentKind.invoice, document }]);
    expect((await ParsedPDF.load(buffer)).getPageCount()).toBe(1);
  },
);

test("long invoices still paginate", async () => {
  const document = await getInvoiceDocument();
  document.items = Array.from({ length: 30 }, (_, index) => ({
    id: index,
    invoice_document_id: document.id,
    kind: ArticleKind.item,
    title: `Work ${index}`,
    description: "Service description",
    amount: 1,
    unit: "m",
    price: 10,
  }));
  const buffer = await renderMultiplePDF([{ kind: DocumentKind.invoice, document }]);
  expect((await ParsedPDF.load(buffer)).getPageCount()).toBeGreaterThan(1);
});

test("invoice table header and rows have space around their separator", async () => {
  const text = vi.spyOn(PDFDocument.prototype, "text");
  const lineTo = vi.spyOn(PDFDocument.prototype, "lineTo");
  const metrics = new PDFDocument({ ...pageOptions, font: regularFont });
  metrics.font(boldFont).fontSize(9);
  const headerBottom = mmToPx(90) + metrics.currentLineHeight();
  try {
    const document = await getInvoiceDocument();
    await renderMultiplePDF([{ kind: DocumentKind.invoice, document }]);
    const textCalls: unknown[][] = text.mock.calls;
    const firstRow = textCalls.find((call) => call[0] === "title1");
    const separator = lineTo.mock.calls.find(
      ([x, y]) =>
        x === appPageOptions.pageWidth - appPageOptions.horizontalMargin &&
        typeof y === "number" &&
        y >= headerBottom &&
        y < headerBottom + 5,
    );
    if (!separator || typeof separator[1] !== "number") throw new Error("Missing separator");
    expect(firstRow?.[2]).toBeGreaterThan(separator[1]);
  } finally {
    text.mockRestore();
    lineTo.mockRestore();
    metrics.end();
  }
});

test("reminder table begins below its introduction and header separator", async () => {
  const document = await getOverdueNoticeDocument();
  const pdf = new PDFDocument({ ...pageOptions, font: regularFont });
  registerPdfFonts(pdf);
  const text = vi.spyOn(pdf, "text");
  const lineTo = vi.spyOn(pdf, "lineTo");
  try {
    pdf.text("Sehr geehrte Damen und Herren,", mmToPx(15), mmToPx(77));
    setInitialReminderText(pdf, document);
    const introBottom = pdf.y;
    createRmdTable(pdf, document, { totalPages: 1, prevY: 0, currY: 0 });
    const textCalls: unknown[][] = text.mock.calls;
    const header = textCalls.find((call) => call[0] === "Rechnungsnummer");
    const headerY = header?.[2];
    expect(headerY).toBeGreaterThan(introBottom);
    const separator = lineTo.mock.calls.find(
      ([x, y]) =>
        x === appPageOptions.pageWidth - appPageOptions.horizontalMargin &&
        y > introBottom &&
        y < introBottom + 25,
    );
    expect(separator?.[1]).toBeGreaterThan(Number(headerY) + mmToPx(4));
  } finally {
    pdf.end();
  }
});
