import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFRawStream,
  decodePDFRawStream,
} from "@cantoo/pdf-lib";
import { InvoiceService } from "@e-invoice-eu/core";
import { describe, expect, test, vi } from "vitest";

import { COMPANY_BIC, COMPANY_IBAN, COMPANY_VAT_CODE } from "@/config";
import { DocumentKind } from "@/global/types/appTypes";
import { renderSinglePDF } from "@/pdf/documentPDF";
import { renderMultiplePDF } from "@/pdf/renderPDF";
import {
  buildZugferdCreditNoteData,
  buildZugferdInvoiceData,
  embedZugferd,
  validateZugferdInvoiceData,
} from "@/pdf/zugferd";
import { getCreditNoteDocument, getInvoiceDocument } from "@/tests/factories";

async function invoiceFixture() {
  const document = await getInvoiceDocument({
    client_postal_code: "12345",
    service_dates: ["2024-02-10", "2024-02-01"],
    invoice_date: "2024-02-11",
    payment_target: "2024-02-25",
  });
  document.items[1].unit = "m²";
  document.items[1].price = 1.005;
  document.items[1].amount = 1;
  return document;
}

async function embeddedXml(buffer: Buffer): Promise<string> {
  const pdf = await PDFDocument.load(buffer);
  const names = pdf.catalog.lookup(PDFName.of("Names"), PDFDict);
  const files = names.lookup(PDFName.of("EmbeddedFiles"), PDFDict);
  const entries = files.lookup(PDFName.of("Names"), PDFArray);
  const attachment = entries.lookup(1, PDFDict);
  expect(attachment.lookup(PDFName.of("AFRelationship"))?.toString()).toBe("/Alternative");
  const embeddedFiles = attachment.lookup(PDFName.of("EF"), PDFDict);
  const stream = embeddedFiles.lookup(PDFName.of("F"));
  if (!(stream instanceof PDFRawStream)) throw new Error("Missing embedded XML stream");
  return Buffer.from(decodePDFRawStream(stream).decode()).toString("utf8");
}

describe("ZUGFeRD credit notes", () => {
  async function creditFixture() {
    const invoice = await invoiceFixture();
    return getCreditNoteDocument({
      client_postal_code: "12345",
      credit_date: "2024-02-20",
      invoice_references: [
        { invoice_document_id: "invoice-1", invoice_date: "2024-01-31" },
        { invoice_document_id: "invoice-2", invoice_date: "2024-02-05" },
      ],
      items: invoice.items.map((item) => ({
        ...item,
        credit_note_document_id: "credit-1",
        price: item.price == null ? item.price : -item.price,
      })),
    });
  }

  test("embeds positive credit amounts and each original invoice reference", async () => {
    const document = await creditFixture();
    const result = await renderSinglePDF({ kind: DocumentKind.creditNote, document });
    const xml = await embeddedXml(result);
    expect(xml).toContain("<ram:TypeCode>381</ram:TypeCode>");
    expect(xml).toContain('<ram:BilledQuantity unitCode="C62">1</ram:BilledQuantity>');
    expect(xml).toContain("<ram:LineTotalAmount>1.01</ram:LineTotalAmount>");
    expect(xml).toContain("<ram:GrandTotalAmount>1.20</ram:GrandTotalAmount>");
    expect(xml).toContain("<ram:IssuerAssignedID>invoice-1</ram:IssuerAssignedID>");
    expect(xml).toContain("<ram:IssuerAssignedID>invoice-2</ram:IssuerAssignedID>");
    expect(xml).toContain(">20240131</qdt:DateTimeString>");
    expect(xml).toContain(">20240205</qdt:DateTimeString>");
    expect(xml).not.toContain("Bitte zahlen Sie bis");
  });

  test("rejects missing references and inconsistent signs", async () => {
    const document = await creditFixture();
    document.invoice_references = [];
    expect(() => buildZugferdCreditNoteData(document)).toThrow("references");
    document.invoice_references = [
      { invoice_document_id: "invoice-1", invoice_date: "2024-01-31" },
    ];
    document.items[1].amount = -1;
    expect(() => buildZugferdCreditNoteData(document)).toThrow("positive quantities");
  });

  test("uses the credit note's own date for the VAT rate and reverse-charge category", async () => {
    const document = await creditFixture();
    document.credit_date = "2020-08-01";
    const invoice = buildZugferdCreditNoteData(document)["ubl:Invoice"];
    expect(invoice["cac:LegalMonetaryTotal"]["cbc:PayableAmount"]).toBe("1.17");
    document.client_reverse_vat = true;
    document.client_vat_id = "ATU12345678";
    const pdf = await renderSinglePDF({ kind: DocumentKind.creditNote, document });
    const xml = await embeddedXml(pdf);
    expect(xml).toContain("<ram:CategoryCode>AE</ram:CategoryCode>");
    expect(xml).toContain("<ram:GrandTotalAmount>1.01</ram:GrandTotalAmount>");
  });

  test("keeps historical credit notes without snapshots as visual-only PDFs", async () => {
    const document = await creditFixture();
    document.invoice_references = null;
    const result = await renderSinglePDF({ kind: DocumentKind.creditNote, document });
    expect(result.toString("latin1")).not.toContain("factur-x.xml");
  });
});

describe("ZUGFeRD invoices", () => {
  test("maps invoice lines, dates, payment terms and rounded totals", async () => {
    const document = await invoiceFixture();
    document.can_have_cash_discount = true;
    document.discount_duration = 7;
    document.discount_percentage = 2;
    const invoice = buildZugferdInvoiceData(document)["ubl:Invoice"];

    expect(invoice["cac:InvoicePeriod"]).toEqual({
      "cbc:StartDate": "2024-02-01",
      "cbc:EndDate": "2024-02-10",
    });
    expect(invoice["cbc:Note"]).toContain("Leistungsdaten: 10.02.2024, 01.02.2024");
    expect(invoice["cac:InvoiceLine"]).toHaveLength(1);
    expect(invoice["cac:InvoiceLine"][0]["cbc:InvoicedQuantity@unitCode"]).toBe("C62");
    expect(invoice["cac:InvoiceLine"][0]["cbc:LineExtensionAmount"]).toBe("1.01");
    expect(invoice["cac:LegalMonetaryTotal"]["cbc:PayableAmount"]).toBe("1.20");
    expect(invoice["cac:PaymentTerms"]?.["cbc:Note"]).toContain("7 Tagen");
  });

  test.each(["m²", "h", "  Unknown unit  "])("uses C62 for unit %s", async (unit) => {
    const document = await invoiceFixture();
    document.items[1].unit = unit;
    const invoice = buildZugferdInvoiceData(document)["ubl:Invoice"];
    expect(invoice["cac:InvoiceLine"][0]["cbc:InvoicedQuantity@unitCode"]).toBe("C62");
    expect(document.items[1].unit).toBe(unit);
  });

  test("preserves buyer and item text without accepting whitespace-only names", async () => {
    const document = await invoiceFixture();
    document.client_company_name = " Company ";
    document.items[0].title = " Heading ";
    document.items[0].description = " Note ";
    document.items[1].title = " Work ";
    document.items[1].description = " Service ";
    const invoice = buildZugferdInvoiceData(document)["ubl:Invoice"];

    expect(invoice["cac:AccountingCustomerParty"]["cac:Party"]["cac:PartyLegalEntity"]).toEqual({
      "cbc:RegistrationName": " Company ",
    });
    expect(invoice["cac:InvoiceLine"][0]).toMatchObject({
      "cbc:Note": " Heading :  Note ",
      "cac:Item": { "cbc:Name": " Work ", "cbc:Description": " Service " },
    });
    document.items[1].title = "  ";
    expect(() => buildZugferdInvoiceData(document)).toThrow("Name of item 1 is required.");
  });

  test("rejects invoice periods with mixed VAT rates", async () => {
    const document = await invoiceFixture();
    document.service_dates = ["2020-06-30", "2020-07-01"];
    expect(() => buildZugferdInvoiceData(document)).toThrow("different VAT rates");
  });

  test("validates reverse-charge buyer VAT ID", async () => {
    const document = await invoiceFixture();
    document.client_country = "AT";
    document.client_reverse_vat = true;
    document.client_vat_id = "  ";
    expect(() => buildZugferdInvoiceData(document)).toThrow("buyer VAT ID");
    document.client_vat_id = "ATU12345678";
    document.service_dates = ["2020-06-30", "2020-07-01"];
    expect(
      buildZugferdInvoiceData(document)["ubl:Invoice"]["cac:LegalMonetaryTotal"][
        "cbc:PayableAmount"
      ],
    ).toBe("1.01");
  });

  test("maps identifiers without changing stored or configured values", async () => {
    const document = await invoiceFixture();
    document.client_country = " AT ";
    document.client_vat_id = " ATU 12345678 ";
    const invoice = buildZugferdInvoiceData(document)["ubl:Invoice"];
    const buyer = invoice["cac:AccountingCustomerParty"]["cac:Party"];
    const seller = invoice["cac:AccountingSupplierParty"]["cac:Party"];
    const account = invoice["cac:PaymentMeans"]?.[0]?.["cac:PayeeFinancialAccount"];
    expect(buyer["cac:PostalAddress"]["cac:Country"]["cbc:IdentificationCode"]).toBe(" AT ");
    expect(buyer["cac:PartyTaxScheme"]?.["cbc:CompanyID"]).toBe(" ATU 12345678 ");
    expect(seller["cac:PartyTaxScheme"]?.[0]?.["cbc:CompanyID"]).toBe(COMPANY_VAT_CODE);
    expect(account?.["cbc:ID"]).toBe(COMPANY_IBAN);
    expect(account?.["cac:FinancialInstitutionBranch"]?.["cbc:ID"]).toBe(COMPANY_BIC);
  });

  test("the e-invoice library rejects an invalid buyer country during generation", async () => {
    const document = await invoiceFixture();
    const validInvoice = buildZugferdInvoiceData(document);
    const originalInvoice = structuredClone(validInvoice);
    expect(() => validateZugferdInvoiceData(validInvoice)).not.toThrow();
    expect(validInvoice).toEqual(originalInvoice);

    document.client_country = "ZZ";
    const invoice = buildZugferdInvoiceData(document);
    expect(() => validateZugferdInvoiceData(invoice)).toThrow("E-invoice data is invalid.");
    const error = vi.fn();
    const service = new InvoiceService({ log: () => {}, warn: () => {}, error });

    await expect(
      service.generate(invoice, { format: "factur-x-en16931", lang: "de" }),
    ).rejects.toThrow();
    expect(error).toHaveBeenCalledWith(expect.stringContaining("cbc:IdentificationCode"));
  });

  test("maps existing timestamps to the same calendar dates shown in the PDF", async () => {
    const document = await invoiceFixture();
    document.invoice_date = "2024-02-11T23:30:00.000Z";
    document.payment_target = "2024-02-25T12:30:00.000Z";
    const invoice = buildZugferdInvoiceData(document)["ubl:Invoice"];
    const displayedDate = new Date(document.invoice_date).toLocaleDateString("de-DE");
    expect(new Date(`${invoice["cbc:IssueDate"]}T12:00:00`).toLocaleDateString("de-DE")).toBe(
      displayedDate,
    );
    expect(invoice["cbc:DueDate"]).toBe("2024-02-25");
  });

  test("embeds the XML in a PDF 1.7 invoice", async () => {
    const document = await invoiceFixture();
    document.items.push({ ...document.items[1], unit: "unknown" });
    const base = await renderMultiplePDF([{ kind: DocumentKind.invoice, document }], false);
    const result = await embedZugferd(base, buildZugferdInvoiceData(document), document.id);
    expect(result.subarray(0, 8).toString("ascii")).toBe("%PDF-1.7");
    expect(result.toString("latin1")).toContain("factur-x.xml");
    const xml = await embeddedXml(result);
    expect(xml).toContain(`<ram:IBANID>${COMPANY_IBAN}</ram:IBANID>`);
    expect(xml.match(/<ram:BilledQuantity unitCode="C62">1<\/ram:BilledQuantity>/g)).toHaveLength(
      2,
    );
    expect(xml).toContain("<ram:LineTotalAmount>1.01</ram:LineTotalAmount>");
    expect(xml).toContain("<ram:GrandTotalAmount>2.40</ram:GrandTotalAmount>");
    expect(xml).toContain("<ram:Content>title1: description1</ram:Content>");
    expect(xml).toContain("<ram:CategoryCode>S</ram:CategoryCode>");
    expect(xml).toContain("<ram:CalculatedAmount>0.38</ram:CalculatedAmount>");
  });

  test("embeds reverse-charge VAT and buyer details in the XML", async () => {
    const document = await invoiceFixture();
    document.client_country = "AT";
    document.client_reverse_vat = true;
    document.client_vat_id = " ATU 12345678 ";
    const base = await renderMultiplePDF([{ kind: DocumentKind.invoice, document }], false);
    const result = await embedZugferd(base, buildZugferdInvoiceData(document), document.id);
    const xml = await embeddedXml(result);

    expect(xml).toContain("<ram:CountryID>AT</ram:CountryID>");
    expect(xml).toContain('<ram:ID schemeID="VA"> ATU 12345678 </ram:ID>');
    expect(xml.match(/<ram:CategoryCode>AE<\/ram:CategoryCode>/g)).toHaveLength(2);
    expect(xml).toContain("<ram:RateApplicablePercent>0</ram:RateApplicablePercent>");
    expect(xml).toContain("<ram:ExemptionReasonCode>VATEX-EU-AE</ram:ExemptionReasonCode>");
    expect(xml).toContain(
      "<ram:ExemptionReason>Steuerschuldnerschaft des Leistungsempfängers</ram:ExemptionReason>",
    );
    expect(xml).toContain("<ram:CalculatedAmount>0.00</ram:CalculatedAmount>");
    expect(xml).toContain("<ram:GrandTotalAmount>1.01</ram:GrandTotalAmount>");
  });

  test("validates existing invoices before rendering", async () => {
    const document = await invoiceFixture();
    document.items[1].price = Number.NaN;
    await expect(renderSinglePDF({ kind: DocumentKind.invoice, document })).rejects.toThrow(
      "Quantity or price of item 1 is invalid.",
    );
  });

  test("maps the service period into CII", async () => {
    const document = await invoiceFixture();
    const base = await renderMultiplePDF([{ kind: DocumentKind.invoice, document }], false);
    let cii = "";
    const logger = { log: () => {}, warn: () => {}, error: () => {} };
    await new InvoiceService(logger).generate(buildZugferdInvoiceData(document), {
      format: "factur-x-en16931",
      lang: "de",
      pdf: { buffer: base, filename: "invoice.pdf", mimetype: "application/pdf" },
      postProcessor: async (data) => {
        cii = JSON.stringify(data);
      },
    });
    expect(JSON.parse(cii)).toMatchObject({
      "rsm:CrossIndustryInvoice": {
        "rsm:SupplyChainTradeTransaction": {
          "ram:ApplicableHeaderTradeSettlement": {
            "ram:BillingSpecifiedPeriod": {
              "ram:StartDateTime": { "udt:DateTimeString": "20240201" },
              "ram:EndDateTime": { "udt:DateTimeString": "20240210" },
            },
          },
        },
      },
    });
  });
});
