import { z } from "zod";

import {
  ArticleKind,
  DocumentKind,
  OfferStatus,
  OrderStatus,
  OverdueNoticeLevel,
  OverdueNoticePaymentStatus,
  PaymentStatus,
} from "@/global/types/appTypes";
import { ErrorCode } from "@/global/types/backendTypes";

import {
  Payload,
  checkItemUnit,
  isIsoDate,
  isoDate,
  listQuery,
  omitServerManagedFields,
  optionalText,
  queryBoolean,
  serverManagedFields,
  text,
} from "./common";

export const reportQuery = listQuery.omit({ search: true });
export type ReportQuery = Payload<typeof reportQuery>;

export const orderListQuery = listQuery.extend({
  detailed: queryBoolean.optional(),
  clientId: z.string().optional(),
});
export type OrderListQuery = Payload<typeof orderListQuery>;

export const orderDocumentsQuery = z.strictObject({
  kind: z.enum(DocumentKind).optional(),
  withItems: queryBoolean.optional(),
  unpaid: queryBoolean.optional(),
});
export type OrderDocumentsQuery = Payload<typeof orderDocumentsQuery>;

const orderFields = {
  client_id: text,
  status: z.enum(OrderStatus),
  title: text,
  description: optionalText,
  can_have_cash_discount: z.boolean(),
  discount_duration: z.number().nullable().optional(),
  discount_percentage: z.number().nullable().optional(),
};

export const orderCreatePayload = z
  .strictObject({ ...serverManagedFields, ...orderFields })
  .transform(omitServerManagedFields);
export type OrderCreatePayload = Payload<typeof orderCreatePayload>;

export const orderUpdatePayload = z
  .strictObject({ ...serverManagedFields, ...z.object(orderFields).partial().shape })
  .transform(omitServerManagedFields);
export type OrderUpdatePayload = Payload<typeof orderUpdatePayload>;

/**
 * A line item of an offer, invoice or credit note.
 * Items are replaced as a whole on every save, so the IDs of stored items are accepted but dropped.
 */
const itemPayload = z
  .strictObject({
    id: z.number().optional(),
    offer_id: z.number().optional(),
    invoice_id: z.number().optional(),
    credit_note_id: z.number().optional(),
    kind: z.enum(ArticleKind),
    title: text,
    description: text,
    unit: text.nullable().optional(),
    price: z.number().nullable().optional(),
    amount: z.number().nullable().optional(),
  })
  .superRefine(checkItemUnit)
  .transform(({ kind, title, description, unit, price, amount }) => ({
    kind,
    title,
    description,
    unit,
    price,
    amount,
  }));

/** Builds the create and update schema of a sub-order; updates may omit any field. */
function subOrderPayloads<Shape extends z.ZodRawShape>(shape: Shape) {
  return {
    create: z.strictObject({ ...serverManagedFields, ...shape }).transform(omitServerManagedFields),
    update: z
      .strictObject({ ...serverManagedFields, ...z.object(shape).partial().shape })
      .transform(omitServerManagedFields),
  };
}

const offerPayloads = subOrderPayloads({
  order_id: text,
  status: z.enum(OfferStatus),
  description: optionalText,
  offer_date: isoDate,
  offer_valid_until: isoDate,
  items: z.array(itemPayload),
});
export const offerCreatePayload = offerPayloads.create;
export type OfferCreatePayload = Payload<typeof offerCreatePayload>;
export const offerUpdatePayload = offerPayloads.update;
export type OfferUpdatePayload = Payload<typeof offerUpdatePayload>;

const serviceDates = z.custom<string[]>(
  (value) => Array.isArray(value) && value.length > 0 && value.every(isIsoDate),
  {
    message: "must be a non-empty list of valid dates in the format YYYY-MM-DD",
    params: { errorCode: ErrorCode.INVALID_DATE },
  },
);

const invoicePayloads = subOrderPayloads({
  order_id: text,
  status: z.enum(PaymentStatus),
  description: optionalText,
  invoice_date: isoDate,
  payment_target: isoDate,
  service_dates: serviceDates,
  items: z.array(itemPayload),
});
export const invoiceCreatePayload = invoicePayloads.create;
export type InvoiceCreatePayload = Payload<typeof invoiceCreatePayload>;
export const invoiceUpdatePayload = invoicePayloads.update;
export type InvoiceUpdatePayload = Payload<typeof invoiceUpdatePayload>;

/**
 * Requires at least one distinct, non-empty invoice document ID.
 * Credit notes and overdue notices created before this check may still have no references
 * until their references are updated.
 */
function invoiceDocumentIds(errorCode: ErrorCode) {
  return z.custom<string[]>(
    (value) =>
      Array.isArray(value) &&
      value.length > 0 &&
      new Set(value).size === value.length &&
      value.every((id) => typeof id === "string" && id.length > 0),
    {
      message:
        "At least one referenced invoice document ID is required, and all IDs must be distinct and non-empty.",
      params: { errorCode },
    },
  );
}

const creditNotePayloads = subOrderPayloads({
  order_id: text,
  status: z.enum(PaymentStatus),
  description: optionalText,
  credit_date: isoDate,
  referenced_invoice_document_ids: invoiceDocumentIds(ErrorCode.INVALID_CREDIT_NOTE),
  items: z.array(itemPayload),
});
export const creditNoteCreatePayload = creditNotePayloads.create;
export type CreditNoteCreatePayload = Payload<typeof creditNoteCreatePayload>;
export const creditNoteUpdatePayload = creditNotePayloads.update;
export type CreditNoteUpdatePayload = Payload<typeof creditNoteUpdatePayload>;

const overdueNoticePayloads = subOrderPayloads({
  order_id: text,
  description: optionalText,
  notice_date: isoDate,
  payments_until: isoDate,
  payment_target: isoDate,
  notice_level: z.enum(OverdueNoticeLevel),
  payment_status: z.enum(OverdueNoticePaymentStatus),
  notice_costs: z.number(),
  default_interest: z.number().nullable().optional(),
  invoice_documents: invoiceDocumentIds(ErrorCode.INVALID_OVERDUE_NOTICE),
});
export const overdueNoticeCreatePayload = overdueNoticePayloads.create;
export type OverdueNoticeCreatePayload = Payload<typeof overdueNoticeCreatePayload>;
export const overdueNoticeUpdatePayload = overdueNoticePayloads.update;
export type OverdueNoticeUpdatePayload = Payload<typeof overdueNoticeUpdatePayload>;
