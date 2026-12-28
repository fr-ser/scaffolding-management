import fs from "fs";
import path from "path";
import PDFDocument from "pdfkit";
import { expect, test, vi } from "vitest";

import { ArticleKind, DocumentKind } from "@/global/types/appTypes";
import { renderMultiplePDF } from "@/pdf/renderPDF";
import {
  getCreditNoteDocument,
  getInvoiceDocument,
  getOfferDocument,
  getOverdueNoticeDocument,
} from "@/tests/factories";

const SNAPSHOT_DIR = path.resolve("src/tests/pdf");

function compareToSnapshot(buffer: Buffer, snapshotFile: string) {
  const snapshotPath = path.join(SNAPSHOT_DIR, snapshotFile);
  const expectedLines = String(fs.readFileSync(snapshotPath)).split("\n");
  String(buffer)
    .split("\n")
    .forEach((resultLine, index) => {
      const expectedLine = expectedLines[index];
      if (expectedLine?.startsWith("(D:") && expectedLine.endsWith("Z)")) return; // creation date differs between runs
      if (expectedLine?.startsWith("/ID [<")) return; // content hash differs between runs
      const xmpCreationDate =
        /^\s*<xmp:CreateDate>\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z<\/xmp:CreateDate>$/;
      if (expectedLine && xmpCreationDate.test(expectedLine)) {
        expect(resultLine).toMatch(xmpCreationDate);
        return;
      }
      expect(resultLine).toBe(expectedLine);
    });
}

test("invoice PDF generation", async () => {
  const buffer = await renderMultiplePDF([
    { kind: DocumentKind.invoice, document: await getInvoiceDocument() },
  ]);
  compareToSnapshot(buffer, "invoice_snapshot.pdf");
});

test("reverse-charge invoice PDF generation", async () => {
  const buffer = await renderMultiplePDF([
    {
      kind: DocumentKind.invoice,
      document: await getInvoiceDocument({
        client_reverse_vat: true,
        client_country: "AT",
        client_vat_id: "ATU12345",
      }),
    },
  ]);
  compareToSnapshot(buffer, "reverse_charge_invoice_snapshot.pdf");
});

test.each([
  ["AT", "Österreich"],
  ["CH", "CH"],
  ["DE", null],
])("renders country %s as %s in the recipient address", async (country, expected) => {
  const text = vi.spyOn(PDFDocument.prototype, "text");

  try {
    const document = await getInvoiceDocument({ client_country: country });
    await renderMultiplePDF([{ kind: DocumentKind.invoice, document }]);
    const strings = text.mock.calls.map((call) => call[0]);
    if (expected) {
      expect(strings).toContain(expected);
    } else {
      expect(strings).not.toContain(country);
    }
  } finally {
    text.mockRestore();
  }
});

test("offer PDF generation", async () => {
  const buffer = await renderMultiplePDF([
    { kind: DocumentKind.offer, document: await getOfferDocument() },
  ]);
  compareToSnapshot(buffer, "offer_snapshot.pdf");
});

test.each([DocumentKind.offer, DocumentKind.creditNote])(
  "rounds fractional lines and totals in %s PDFs",
  async (kind) => {
    const text = vi.spyOn(PDFDocument.prototype, "text");
    const price = kind === DocumentKind.offer ? 0.045 : -0.045;
    const item = {
      id: 1,
      kind: ArticleKind.item,
      title: "Work",
      description: "",
      amount: 1,
      unit: "m",
      price,
    };
    try {
      if (kind === DocumentKind.offer) {
        const document = await getOfferDocument({
          offer_date: "2026-01-01",
          items: [{ ...item, offer_document_id: "document_id" }],
        });
        await renderMultiplePDF([{ kind: DocumentKind.offer, document }]);
      } else {
        const document = await getCreditNoteDocument({
          credit_date: "2026-01-01",
          items: [{ ...item, credit_note_document_id: "document_id" }],
        });
        await renderMultiplePDF([{ kind: DocumentKind.creditNote, document }]);
      }
      const strings = text.mock.calls.map((call) => call[0]);
      const sign = price < 0 ? "-" : "";
      expect(strings).toContain(`${sign}0,05`);
      expect(strings).toContain(`${sign}0,01`);
      expect(strings).toContain(`${sign}0,06`);
      expect(strings).toContain(`${sign}0,05 €`);
      expect(strings).toContain(`${sign}0,01 €`);
      expect(strings).toContain(`${sign}0,06 €`);
    } finally {
      text.mockRestore();
    }
  },
);

test("overdue notice PDF generation", async () => {
  const buffer = await renderMultiplePDF([
    { kind: DocumentKind.overdueNotice, document: await getOverdueNoticeDocument() },
  ]);
  compareToSnapshot(buffer, "overdue_notice_snapshot.pdf");
});

test("shows the invoice date instead of the document creation date in reminder PDFs", async () => {
  const text = vi.spyOn(PDFDocument.prototype, "text");

  try {
    const invoice = await getInvoiceDocument({
      invoice_date: "2026-11-01",
      creation_date: "2026-12-28",
    });
    const document = await getOverdueNoticeDocument({ invoice_documents: [invoice] });
    await renderMultiplePDF([{ kind: DocumentKind.overdueNotice, document }]);
    const strings = text.mock.calls.map((call) => call[0]);
    expect(strings).toContain("01.11.2026");
    expect(strings).not.toContain("28.12.2026");
  } finally {
    text.mockRestore();
  }
});

test("credit note PDF generation", async () => {
  const buffer = await renderMultiplePDF([
    {
      kind: DocumentKind.creditNote,
      document: await getCreditNoteDocument({
        credit_date: "2024-02-20",
        invoice_references: [{ invoice_document_id: "invoice-1", invoice_date: "2024-01-31" }],
        items: [
          {
            id: 1,
            credit_note_document_id: "document_id",
            kind: ArticleKind.heading,
            title: "title1",
            description: "description1",
          },
          {
            id: 2,
            credit_note_document_id: "document_id",
            kind: ArticleKind.item,
            title: "title2",
            description: "description2",
            unit: "unit",
            price: -10,
            amount: 100,
          },
        ],
      }),
    },
  ]);
  compareToSnapshot(buffer, "credit_note_snapshot.pdf");
});
