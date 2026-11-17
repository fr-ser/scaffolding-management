# Plan: ZUGFeRD E-Invoice Generation

## Background and Scope

German domestic B2B e-invoicing requirements under § 14 UStG began on 1 January 2025, subject to statutory transition periods and exceptions.
This plan targets ZUGFeRD 2.x / Factur-X with the EN16931 (COMFORT) profile: a visual PDF/A-3 invoice with an embedded CII XML invoice.
Confirm the applicable obligations and transition periods for this business separately.

Only `InvoiceDocument` is in scope.
Offers, overdue notices, and credit notes remain visual PDFs; credit notes may be addressed separately using CII type code `381`.
Individual invoice downloads, emailed invoices, and new Dropbox invoice backups should use the same hybrid generation path.
Combined downloads remain visual-only and must be clearly identified as such.
Existing backups are not automatically regenerated.

## Library and Compliance

Use `@e-invoice-eu/core` with `format: 'factur-x-en16931'` and an existing PDFKit buffer.
The implementation in `car-repair-management` demonstrates this integration without LibreOffice, but library input validation and successful XML embedding do not establish PDF/A-3 or EN16931 compliance.
Independently validate representative outputs before describing them as compliant or relying on them as production e-invoices.
The installed `@e-invoice-eu/core` 3.4.4 package declares the WTFPL licence, rather than the LGPL-3.0 stated in the earlier evaluation.
Review its actual version and dependency licences before adoption.

The renderer uses embedded Open Sans fonts, including bold and italic variants.
Generate PDF 1.7 and embed appropriately licensed fonts for all variants used by the renderer, as the other implementation did with Liberation Serif regular and bold.
Verify that fonts, PDF metadata, color profiles, attachment relationship and other PDF/A-3 requirements are actually satisfied; changing the PDF version and fonts alone is insufficient.

## Data Mapping and Gaps

Map from the immutable `InvoiceDocument` and its `items`, not from the current client or order.
The seller details are configuration rather than snapshot fields, so changing those settings can change regenerated historical invoices; assess this limitation before relying on regeneration for archival accuracy.

| EN16931 term | Source and implementation notes |
|---|---|
| Invoice number (BT-1) | `id` |
| Issue date (BT-2) | `invoice_date` |
| Due date (BT-9) | `payment_target` |
| Currency (BT-5) | `EUR` |
| Service date or period (BT-72–74) | Use the single date when there is one; for multiple dates, use the earliest and latest as the service period, as requested, and preserve the individual dates in an invoice note. |
| Seller (BG-4/5) | `COMPANY_NAME`, `COMPANY_STREET_AND_NUMBER`, separate postal code and city, country code, and applicable VAT ID or tax number |
| Buyer (BG-7/8) | Snapshot fields `client_company_name` or `client_first_name` and `client_last_name`, `client_street_and_number`, `client_postal_code`, `client_city`, and `client_country`. |
| Buyer reference (BT-10) | Consider `client_id` where appropriate; do not substitute it for a buyer-provided reference when one is required. |
| Buyer VAT ID (BT-48) | Snapshot field `client_vat_id`; required for reverse-charge invoices and otherwise included when provided. |
| Invoice lines (BG-25) | `items` of kind `Artikel`; use the item `title` and `description` to preserve the identity of the service. |
| Line quantity, price and net amount (BT-129, BT-146, BT-131) | `amount`, `price`, and the line amount rounded to cents using the existing calculation rules. |
| Unit code (BT-130) | Use `C62` (piece) for every line for now; mapping free-text units to UN/ECE codes is deferred. |
| VAT category and rate (BT-151/152) | Standard category `S` and `getVatRate({ isoDate: service_dates[0] })`, or category `AE` with zero VAT and reason `VATEX-EU-AE` for `client_reverse_vat`. |
| Payment means (BT-81/84/86) | SEPA credit transfer (`58`), `COMPANY_IBAN`, and `COMPANY_BIC`, using the configured values unchanged. |
| Payment terms (BT-20) | Match the visual invoice, including `can_have_cash_discount`, `discount_duration`, and `discount_percentage` when applicable. |

`Hinweis` items are not billable invoice lines.
Preserve their meaningful text in appropriate invoice or line notes, and verify ordering and the library's supported representation rather than creating invalid zero-price lines.
The hardcoded XML unit can differ from the free-text unit shown on the invoice and misrepresent the billed quantity.
Map or standardize stored units as a deferred follow-up.
Seller and buyer addresses and item fields can be missing in existing data, so validate all required mapped fields explicitly.
Do not silently replace missing item descriptions with generic names that may not identify the service adequately.

Split `VITE_COMPANY_POSTAL_CODE_AND_CITY` into `VITE_COMPANY_POSTAL_CODE` and `VITE_COMPANY_CITY` rather than parsing the combined string.
Derive `COMPANY_POSTAL_CODE_AND_CITY` in `backend/src/config.ts` and update the frontend's direct uses in `DocumentTitle.vue`, `DocumentEmail.vue`, and `DocumentFooter.vue` to preserve the visual address.
Update tracked environment examples.
Production and UAT configurations require a manual migration to the two new variables before deployment.
Do not modify user-managed ignored environment files without permission.

## Implementation

### 1. Validate Invoice Data and Calculations

Add backend validation before creating an invoice snapshot in `backend/src/routes/orders/invoices.ts`.
Validate invoice dates when creating or updating invoices, and trust stored dates during XML mapping.
Use the same date-format validation when creating or updating offers, credit notes, overdue notices, and client birthdays, with entity-specific required and optional fields.
Require a valid invoice number, seller and buyer information, and at least one billable item with a meaningful name, unit, quantity, and price, as required by the chosen profile.
Validate discount fields when enabled, and reject invalid input with actionable errors before saving the snapshot.
Return invoice validation codes or the shared invalid-date code with English details, log validation errors, and show German messages in the frontend that distinguish invalid dates from other invoice errors.
Preserve client names and item text from the source records in invoice snapshots and generated invoices.
Require the buyer VAT ID for reverse-charge invoices both when saving the client and when generating an invoice from a snapshot.
The e-invoice library validates the buyer country code during PDF generation, after the client and invoice snapshot have been saved.
Keep validation inside the existing transactional creation flow as appropriate and preserve its duplicate-document handling.
For already saved invalid snapshots, do not modify historical data or return a plain PDF as if it were an e-invoice.

Use a shared, tested calculation approach for XML, visual totals, and frontend display, including VAT and gross rounding, so that fractional quantities and prices cannot produce inconsistent amounts.
The shared calculation rounds each line to cents, sums the lines, rounds VAT to cents, and adds the rounded VAT to net.
Corrected rounding applies to all invoices, including regenerated historical invoices, as requested.
Offers and credit notes use the same calculation in the frontend and PDF.
Reminder totals add the rounded invoice totals and individually rounded fees in the frontend, PDF, and payment QR code.
Share or align number and date formatting between the frontend invoice view and backend PDF wherever differences could misrepresent invoice values.
Check the impact on existing invoices, QR payment amounts, and other document types before changing their calculations.

### 2. Generate the Hybrid Invoice

Install `@e-invoice-eu/core` in the backend and create `backend/src/pdf/zugferd.ts`.
Map the snapshot and its validated items to the library's invoice model, then call `InvoiceService.generate` with the base PDF buffer and return the resulting buffer.
Use stored and configured identifiers such as VAT ID, IBAN, and BIC unchanged in XML.
Correct invalid stored or configured identifiers at their source rather than silently changing them during generation.
Avoid unnecessary changes to existing invoice snapshots.
Ensure the invoice's visual and machine-readable content agree on names, dates, line items, totals, VAT, and payment terms.

Keep the visual `renderMultiplePDF` path available for combined PDFs.
Introduce a shared single-document generation path that embeds XML only for invoices, so downloads, email, and backups cannot accidentally diverge.
Convert to base64 only after embedding for email.
Propagate and log generation failures; do not send, download, or back up a visual-only PDF as a successful e-invoice.
Account for the library's Nest logger in the application's logging and tests.

### 3. Integrate Delivery Paths

- In `backend/src/routes/documents/index.ts`, route a single invoice in `POST /pdf-download` through the hybrid generator and keep multi-document requests visual-only.
- In the same file, use the hybrid generator for invoice email attachments; the current attachment filename comes from `payload.attachmentName`, so coordinate any invoice filename change with `frontend/src/components/documents/DocumentEmail.vue` rather than assuming it is generated by the backend.
- In `backend/src/tasks/backup/document_backup.ts`, use the same single-document generator for invoices and preserve the existing Dropbox path and filename conventions.
  Ensure a generation or upload failure is reported and the backup checkpoint does not advance past failed documents.
  If continuing after an individual failure is implemented, retain a retryable checkpoint and report the overall failure.
- In `frontend/src/views/DocumentView.vue` and `DocumentListView.vue`, use consistent single-invoice filenames such as `<id>_ZUGFeRD.pdf` and update the button or indicator without asserting compliance before validation.
  Both views currently choose download filenames client-side, independently of the response header.
- Warn when downloading multiple selected documents that the combined PDF is a print view and not an e-invoice, and direct users to download invoices individually.
  Do not make a blanket claim about entitlement to input tax deduction.

### 4. Tests and Independent Validation

Add focused mapper and integration tests using existing invoice fixtures.
Extract `factur-x.xml` from the generated PDF and assert actual invoice data, payment terms, hardcoded unit codes, notes, identifiers, line totals, VAT, and attachment metadata.
Cover fractional prices and quantities, historical VAT rates, cash discounts, multiple service dates, unknown units, missing values, and invalid existing snapshots.
Test the single-invoice download, email attachment, and backup paths, including failure propagation and checkpoint behavior; verify that multi-document downloads and non-invoice documents remain visual-only.
Keep the existing visual PDF snapshot tests and update snapshots only for intentional rendering changes.

Independent verification remains an explicit human follow-up before production use.
Validate representative outputs with the [Mustang Validator](https://www.mustangproject.org/validator/) and an independent PDF/A validator such as [veraPDF](https://verapdf.org/), and use the [EU e-invoicing validator](https://www.itb.ec.europa.eu/invoice/upload) for the applicable XML validation.
Confirm each validator's accepted input format and avoid uploading real customer information to external services without authorization.
Resolve all reported PDF/A-3 and EN16931 issues before claiming compliance.

## Relevant Files

- `backend/src/config.ts`, tracked environment files, and deployment documentation.
- `backend/src/routes/orders/invoices.ts` and `backend/src/db/entities/documents.ts` / `document_items.ts`.
- `backend/src/pdf/renderPDF.ts`, `invoice.ts`, `renderHelpers.ts`, and the new `zugferd.ts`.
- `backend/src/routes/documents/index.ts` and `backend/src/tasks/backup/document_backup.ts`.
- `backend/src/global/helpers.ts`, shared with the frontend through an alias.
- `backend/src/tests/pdf/`, relevant route and backup tests, and existing frontend tests.
- `frontend/src/views/DocumentView.vue`, `DocumentListView.vue`, and the document components.
