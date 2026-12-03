import { FormatFactoryService, Invoice, InvoiceService, invoiceSchema } from "@e-invoice-eu/core";
import Ajv2019 from "ajv/dist/2019";

import {
  COMPANY_BIC,
  COMPANY_CITY,
  COMPANY_IBAN,
  COMPANY_NAME,
  COMPANY_POSTAL_CODE,
  COMPANY_STREET_AND_NUMBER,
  COMPANY_VAT_CODE,
} from "@/config";
import { formatIsoDateString, formatNumber, getVatRate } from "@/global/helpers";
import {
  getInvoiceLineNet,
  getInvoiceNetSum,
  getInvoiceTotals,
} from "@/global/invoiceCalculations";
import { ArticleKind } from "@/global/types/appTypes";
import { ErrorCode } from "@/global/types/backendTypes";
import { CreditNoteDocument, InvoiceDocument, OrderItem } from "@/global/types/entities";
import { ApiError } from "@/helpers/apiErrors";
import { log } from "@/helpers/logging";

class InvoiceValidationError extends ApiError {
  constructor(detail: string) {
    super(ErrorCode.INVALID_INVOICE, 400, detail);
  }
}

export class CreditNoteValidationError extends ApiError {
  constructor(detail: string) {
    super(ErrorCode.INVALID_CREDIT_NOTE, 400, detail);
  }
}

const logger = {
  log: (message: string) => log(message),
  warn: (message: string) => log(`Warning: ${message}`),
  error: (message: string) => log(`Error: ${message}`),
};
const schema = structuredClone(invoiceSchema);
new FormatFactoryService().createFormatService("factur-x-en16931", logger).patchSchema(schema);
const validateInvoiceSchema = new Ajv2019({
  strict: true,
  allErrors: true,
  useDefaults: true,
}).compile(schema);

export function validateZugferdInvoiceData(invoice: Invoice): void {
  if (!validateInvoiceSchema(structuredClone(invoice))) {
    log(`Invalid e-invoice data: ${JSON.stringify(validateInvoiceSchema.errors)}`);
    throw new InvoiceValidationError("E-invoice data is invalid.");
  }
}

type BuyerCountryCode =
  Invoice["ubl:Invoice"]["cac:AccountingCustomerParty"]["cac:Party"]["cac:PostalAddress"]["cac:Country"]["cbc:IdentificationCode"];

function requiredText(value: string | null | undefined, field: string): string {
  if (!value?.trim()) throw new InvoiceValidationError(`${field} is required.`);
  return value;
}

function toCalendarDate(value: string): string {
  if (value.length === 10) return value;
  const date = new Date(value);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function buildZugferdInvoiceData(
  document: Omit<InvoiceDocument, "items"> & { items: OrderItem[] },
): Invoice {
  const id = requiredText(document.id, "Invoice number");
  const issueDate = toCalendarDate(document.invoice_date);
  const dueDate = toCalendarDate(document.payment_target);
  const serviceDates = document.service_dates.map(toCalendarDate);
  const sortedDates = [...serviceDates].sort();
  const vatRate = document.client_reverse_vat ? 0 : getVatRate({ isoDate: serviceDates[0] });
  if (
    !document.client_reverse_vat &&
    serviceDates.some((date) => getVatRate({ isoDate: date }) !== vatRate)
  ) {
    throw new InvoiceValidationError("Service dates with different VAT rates are not supported.");
  }

  const buyerName = document.client_company_name?.trim()
    ? document.client_company_name
    : [document.client_first_name, document.client_last_name]
        .filter((name) => name?.trim())
        .join(" ");
  // The e-invoice library validates country codes against its schema.
  const country = requiredText(document.client_country, "Buyer country") as BuyerCountryCode;
  const buyerVatId = document.client_vat_id;
  if (document.client_reverse_vat && !buyerVatId?.trim()) {
    throw new InvoiceValidationError("A buyer VAT ID is required for reverse charge.");
  }
  // EN 16931 VAT categories: AE = reverse charge; S = standard rate.
  const vatCategory = document.client_reverse_vat ? "AE" : "S";
  const billableItems = document.items.filter((item) => item.kind === ArticleKind.item);
  if (!billableItems.length)
    throw new InvoiceValidationError("At least one invoice item is required.");
  const lineNotes: string[] = [];
  let pendingNotes: string[] = [];
  for (const item of document.items) {
    if (item.kind === ArticleKind.heading) {
      const note = [item.title, item.description].filter((text) => text?.trim()).join(": ");
      if (note) pendingNotes.push(note);
    } else if (item.kind === ArticleKind.item) {
      lineNotes.push(pendingNotes.join("\n"));
      pendingNotes = [];
    }
  }
  const lines: Invoice["ubl:Invoice"]["cac:InvoiceLine"][number][] = billableItems.map(
    (item, index) => {
      const name = requiredText(item.title, `Name of item ${index + 1}`);
      requiredText(item.unit, `Unit of item ${index + 1}`);
      if (
        item.price == null ||
        item.amount == null ||
        !Number.isFinite(item.price) ||
        !Number.isFinite(item.amount) ||
        item.price < 0 ||
        item.amount === 0
      ) {
        throw new InvoiceValidationError(`Quantity or price of item ${index + 1} is invalid.`);
      }

      return {
        "cbc:ID": String(index + 1),
        ...(lineNotes[index] && { "cbc:Note": lineNotes[index] }),
        "cbc:InvoicedQuantity": String(item.amount),
        "cbc:InvoicedQuantity@unitCode": "C62",
        "cbc:LineExtensionAmount": getInvoiceLineNet(item.price, item.amount).toFixed(2),
        "cbc:LineExtensionAmount@currencyID": "EUR",
        "cac:Item": {
          "cbc:Name": name,
          ...(item.description?.trim() && { "cbc:Description": item.description }),
          "cac:ClassifiedTaxCategory": {
            "cbc:ID": vatCategory,
            "cbc:Percent": String(vatRate * 100),
            "cac:TaxScheme": { "cbc:ID": "VAT" },
          },
        },
        "cac:Price": {
          "cbc:PriceAmount": String(item.price),
          "cbc:PriceAmount@currencyID": "EUR",
        },
      };
    },
  );
  const [firstLine, ...remainingLines] = lines;
  if (!firstLine) throw new InvoiceValidationError("At least one invoice item is required.");

  if (
    document.can_have_cash_discount &&
    (!Number.isFinite(document.discount_duration) ||
      document.discount_duration <= 0 ||
      !Number.isFinite(document.discount_percentage) ||
      document.discount_percentage <= 0 ||
      document.discount_percentage > 100)
  ) {
    throw new InvoiceValidationError("The cash discount details are invalid.");
  }
  const notes = pendingNotes;
  if (serviceDates.length > 1) {
    notes.unshift(`Leistungsdaten: ${serviceDates.map(formatIsoDateString).join(", ")}`);
  }
  let paymentTerms = `Bitte zahlen Sie bis zum ${formatIsoDateString(dueDate)} ohne Abzug.`;
  if (document.can_have_cash_discount) {
    paymentTerms += ` Bei Zahlung innerhalb von ${document.discount_duration} Tagen sind ${formatNumber(document.discount_percentage)}% Skonto möglich.`;
  }
  const totals = getInvoiceTotals(getInvoiceNetSum(billableItems), vatRate);
  const vatPercent = String(vatRate * 100);

  return {
    "ubl:Invoice": {
      "cbc:ID": id,
      "cbc:IssueDate": issueDate,
      "cbc:DueDate": dueDate,
      "cbc:InvoiceTypeCode": "380",
      "cbc:DocumentCurrencyCode": "EUR",
      ...(notes.length && { "cbc:Note": notes }),
      ...(sortedDates.length === 1
        ? { "cac:Delivery": { "cbc:ActualDeliveryDate": sortedDates[0] } }
        : {
            "cac:InvoicePeriod": {
              "cbc:StartDate": sortedDates[0],
              "cbc:EndDate": sortedDates[sortedDates.length - 1],
            },
          }),
      "cac:AccountingSupplierParty": {
        "cac:Party": {
          "cac:PostalAddress": {
            "cbc:StreetName": requiredText(COMPANY_STREET_AND_NUMBER, "Seller street"),
            "cbc:CityName": requiredText(COMPANY_CITY, "Seller city"),
            "cbc:PostalZone": requiredText(COMPANY_POSTAL_CODE, "Seller postal code"),
            "cac:Country": { "cbc:IdentificationCode": "DE" },
          },
          "cac:PartyTaxScheme": [
            {
              "cbc:CompanyID": requiredText(COMPANY_VAT_CODE, "Seller VAT ID"),
              "cac:TaxScheme": { "cbc:ID": "VAT" },
            },
          ],
          "cac:PartyLegalEntity": {
            "cbc:RegistrationName": requiredText(COMPANY_NAME, "Seller name"),
          },
        },
      },
      "cac:AccountingCustomerParty": {
        "cac:Party": {
          "cac:PostalAddress": {
            "cbc:StreetName": requiredText(document.client_street_and_number, "Buyer street"),
            "cbc:CityName": requiredText(document.client_city, "Buyer city"),
            "cbc:PostalZone": requiredText(document.client_postal_code, "Buyer postal code"),
            "cac:Country": { "cbc:IdentificationCode": country },
          },
          ...(buyerVatId && {
            "cac:PartyTaxScheme": {
              "cbc:CompanyID": buyerVatId,
              "cac:TaxScheme": { "cbc:ID": "VAT" },
            },
          }),
          "cac:PartyLegalEntity": { "cbc:RegistrationName": requiredText(buyerName, "Buyer name") },
        },
      },
      "cac:PaymentMeans": [
        {
          "cbc:PaymentMeansCode": "58",
          "cac:PayeeFinancialAccount": {
            "cbc:ID": requiredText(COMPANY_IBAN, "IBAN"),
            "cac:FinancialInstitutionBranch": {
              "cbc:ID": requiredText(COMPANY_BIC, "BIC"),
            },
          },
        },
      ],
      "cac:PaymentTerms": { "cbc:Note": paymentTerms },
      "cac:TaxTotal": [
        {
          "cbc:TaxAmount": totals.vat.toFixed(2),
          "cbc:TaxAmount@currencyID": "EUR",
          "cac:TaxSubtotal": [
            {
              "cbc:TaxableAmount": totals.net.toFixed(2),
              "cbc:TaxableAmount@currencyID": "EUR",
              "cbc:TaxAmount": totals.vat.toFixed(2),
              "cbc:TaxAmount@currencyID": "EUR",
              "cac:TaxCategory": {
                "cbc:ID": vatCategory,
                "cbc:Percent": vatPercent,
                ...(document.client_reverse_vat && {
                  "cbc:TaxExemptionReasonCode": "VATEX-EU-AE" as const,
                  "cbc:TaxExemptionReason": "Steuerschuldnerschaft des Leistungsempfängers",
                }),
                "cac:TaxScheme": { "cbc:ID": "VAT" },
              },
            },
          ],
        },
      ],
      "cac:LegalMonetaryTotal": {
        "cbc:LineExtensionAmount": totals.net.toFixed(2),
        "cbc:LineExtensionAmount@currencyID": "EUR",
        "cbc:TaxExclusiveAmount": totals.net.toFixed(2),
        "cbc:TaxExclusiveAmount@currencyID": "EUR",
        "cbc:TaxInclusiveAmount": totals.gross.toFixed(2),
        "cbc:TaxInclusiveAmount@currencyID": "EUR",
        "cbc:PayableAmount": totals.gross.toFixed(2),
        "cbc:PayableAmount@currencyID": "EUR",
      },
      "cac:InvoiceLine": [firstLine, ...remainingLines],
    },
  };
}

export function buildZugferdCreditNoteData(
  document: Omit<CreditNoteDocument, "items"> & { items: OrderItem[] },
): Invoice {
  if (!document.invoice_references?.length) {
    throw new CreditNoteValidationError("Invoice references are required.");
  }
  const items = document.items.map((item) => {
    if (
      item.kind === ArticleKind.item &&
      (item.price == null || item.price > 0 || item.amount == null || item.amount <= 0)
    ) {
      throw new CreditNoteValidationError(
        "Credit note items require non-positive prices and positive quantities.",
      );
    }
    return { ...item, price: item.price == null ? item.price : -item.price };
  });
  let invoice: Invoice;
  try {
    invoice = buildZugferdInvoiceData({
      ...document,
      invoice_id: document.credit_note_id,
      invoice_date: document.credit_date,
      payment_target: document.credit_date,
      service_dates: [document.credit_date],
      can_have_cash_discount: false,
      discount_duration: 0,
      discount_percentage: 0,
      items,
    });
    const data = invoice["ubl:Invoice"];
    data["cbc:InvoiceTypeCode"] = "381";
    data["cac:BillingReference"] = document.invoice_references.map((reference) => ({
      "cac:InvoiceDocumentReference": {
        "cbc:ID": reference.invoice_document_id,
        "cbc:IssueDate": toCalendarDate(reference.invoice_date),
      },
    }));
    delete data["cbc:DueDate"];
    delete data["cac:PaymentMeans"];
    data["cac:PaymentTerms"] = {
      "cbc:Note":
        "Der gutgeschriebene Betrag wird mit Ihrer nächsten Rechnung verrechnet oder auf Wunsch erstattet.",
    };
    validateZugferdInvoiceData(invoice);
  } catch (error) {
    if (error instanceof ApiError)
      throw new CreditNoteValidationError(error.detail ?? "Credit note data is invalid.");
    throw error;
  }
  return invoice;
}

export async function embedZugferd(
  pdfBuffer: Buffer,
  invoice: Invoice,
  documentId: string,
): Promise<Buffer> {
  const service = new InvoiceService(logger);
  const result = await service.generate(invoice, {
    format: "factur-x-en16931",
    lang: "de",
    pdf: { buffer: pdfBuffer, filename: `${documentId}.pdf`, mimetype: "application/pdf" },
  });
  if (typeof result === "string")
    throw new Error("Die E-Rechnung konnte nicht als PDF erzeugt werden.");
  return Buffer.from(result);
}
