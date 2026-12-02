/**
 * Regenerates the PDF snapshot files used by pdf.test.ts.
 *
 * Run via: npm run generate-pdf-snapshots (from backend/)
 *
 * Must be run with CONFIG_PATH pointing to .env.development so that
 * VITE_COMPANY_* env vars match the environment used by the test runner.
 */
import fs from "fs";
import path from "path";

import { ArticleKind, DocumentKind } from "@/global/types/appTypes";
import { renderMultiplePDF } from "@/pdf/renderPDF";
import {
  getCreditNoteDocument,
  getInvoiceDocument,
  getOfferDocument,
  getOverdueNoticeDocument,
} from "@/tests/factories";

const SNAPSHOT_DIR = path.resolve("src/tests/pdf");

async function main() {
  const invoicePdf = await renderMultiplePDF([
    { kind: DocumentKind.invoice, document: await getInvoiceDocument() },
  ]);
  fs.writeFileSync(path.join(SNAPSHOT_DIR, "invoice_snapshot.pdf"), invoicePdf);
  console.log("Written: invoice_snapshot.pdf");

  const reverseChargeInvoicePdf = await renderMultiplePDF([
    {
      kind: DocumentKind.invoice,
      document: await getInvoiceDocument({
        client_reverse_vat: true,
        client_country: "AT",
        client_vat_id: "ATU12345",
      }),
    },
  ]);
  fs.writeFileSync(
    path.join(SNAPSHOT_DIR, "reverse_charge_invoice_snapshot.pdf"),
    reverseChargeInvoicePdf,
  );
  console.log("Written: reverse_charge_invoice_snapshot.pdf");

  const offerPdf = await renderMultiplePDF([
    { kind: DocumentKind.offer, document: await getOfferDocument() },
  ]);
  fs.writeFileSync(path.join(SNAPSHOT_DIR, "offer_snapshot.pdf"), offerPdf);
  console.log("Written: offer_snapshot.pdf");

  const overduePdf = await renderMultiplePDF([
    { kind: DocumentKind.overdueNotice, document: await getOverdueNoticeDocument() },
  ]);
  fs.writeFileSync(path.join(SNAPSHOT_DIR, "overdue_notice_snapshot.pdf"), overduePdf);
  console.log("Written: overdue_notice_snapshot.pdf");

  const creditNotePdf = await renderMultiplePDF([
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
  fs.writeFileSync(path.join(SNAPSHOT_DIR, "credit_note_snapshot.pdf"), creditNotePdf);
  console.log("Written: credit_note_snapshot.pdf");
}

void main();
