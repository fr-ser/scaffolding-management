import { InvoiceDocument } from "@/db/entities/documents";
import { Invoice } from "@/db/entities/invoice";
import { createInvoice, createInvoiceDocument, updateInvoice } from "@/mutations/invoices";
import { createSubOrderRouter } from "@/routes/orders/subOrderRouter";
import { invoiceCreatePayload, invoiceUpdatePayload } from "@/schemas/orders";

export const invoicesRouter = createSubOrderRouter({
  entity: Invoice,
  documentEntity: InvoiceDocument,
  documentForeignKey: "invoice_id",
  createSchema: invoiceCreatePayload,
  updateSchema: invoiceUpdatePayload,
  create: createInvoice,
  update: updateInvoice,
  createDocument: createInvoiceDocument,
});
