import { describe, expect, test, vi } from "vitest";

import { InvoiceDocumentItem } from "@/db/entities/document_items";
import { ArticleKind, DocumentKind } from "@/global/types/appTypes";
import { sendMail } from "@/services/email";
import { getRequest, useTestApp } from "@/tests/api-utils";
import { getInvoiceDocument, getOfferDocument } from "@/tests/factories";

vi.mock("@/services/email", () => ({ sendMail: vi.fn() }));

describe("invoice PDF delivery", () => {
  const app = useTestApp();

  async function createInvoiceDocument(id: string, unit: string) {
    const invoice = await getInvoiceDocument(
      { id, client_postal_code: "12345", service_dates: ["2024-01-01"], items: [] },
      app.dataSource,
    );
    await app.dataSource.manager.insert(InvoiceDocumentItem, {
      invoice_document_id: invoice.id,
      kind: ArticleKind.item,
      title: "Work",
      description: "Work description",
      unit,
      price: 10,
      amount: 2,
    });
    return invoice;
  }

  // PDF responses are binary, so these requests bypass `app.send`
  const download = (body: { kind: DocumentKind; id: string }[]) =>
    fetch(getRequest(app.server, "api/documents/pdf-download", { method: "POST", body }));

  test("downloads and emails hybrid invoices, while combined PDFs remain visual-only", async () => {
    const invoice = await createInvoiceDocument("valid-invoice", "m²");
    const offer = await getOfferDocument({ id: "offer_id" }, app.dataSource);
    const invoicePayload = { kind: DocumentKind.invoice, id: invoice.id };

    const single = await download([invoicePayload]);
    expect(single.status).toBe(200);
    expect(single.headers.get("content-disposition")).toContain("_ZUGFeRD.pdf");
    expect(Buffer.from(await single.arrayBuffer()).toString("latin1")).toContain("factur-x.xml");

    const combined = await download([invoicePayload, { kind: DocumentKind.offer, id: offer.id }]);
    expect(combined.status).toBe(200);
    expect(Buffer.from(await combined.arrayBuffer()).toString("latin1")).not.toContain(
      "factur-x.xml",
    );

    const form = new FormData();
    form.set(
      "payload",
      JSON.stringify({
        ...invoicePayload,
        recipient: "buyer@example.com",
        subject: "Invoice",
        message: "Invoice",
        attachmentName: "invoice.pdf",
      }),
    );
    const request = getRequest(app.server, "api/documents/send-email", { method: "POST" });
    const response = await fetch(new Request(request, { body: form }));
    expect(response.status).toBe(201);
    const attachments = vi.mocked(sendMail).mock.calls[0][3]!;
    expect(Buffer.from(attachments[0].content!, "base64").toString("latin1")).toContain(
      "factur-x.xml",
    );
  });

  test("returns a JSON error when downloading an invalid invoice", async () => {
    const invoice = await createInvoiceDocument("invalid-invoice", "");

    const response = await app.send("api/documents/pdf-download", {
      method: "POST",
      body: [{ kind: DocumentKind.invoice, id: invoice.id }],
    });
    expect(response.headers.get("content-type")).toContain("application/json");
    expect(response).toMatchObject({
      status: 400,
      body: { error: { code: "INVALID_INVOICE", detail: "Unit of item 1 is required." } },
    });
  });
});
