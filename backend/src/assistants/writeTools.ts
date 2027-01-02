import { EntityTarget, FindOptionsOrder, FindOptionsRelations, FindOptionsWhere } from "typeorm";
import { z } from "zod";

import { getAppDataSource } from "@/db";
import { CreditNote } from "@/db/entities/credit_note";
import { Invoice } from "@/db/entities/invoice";
import { Offer } from "@/db/entities/offer";
import { Order } from "@/db/entities/order";
import { OrderItem } from "@/db/entities/order_items";
import { OverdueNotice } from "@/db/entities/overdue_notice";
import { getInvoiceNetSum } from "@/global/invoiceCalculations";
import { RENTAL_NOTE_TITLE, getAutomaticRentalNote } from "@/global/rentalNote";
import {
  ArticleKind,
  ClientSalutation,
  DocumentKind,
  OfferStatus,
  OrderStatus,
  OverdueNoticeLevel,
  OverdueNoticePaymentStatus,
  PaymentStatus,
} from "@/global/types/appTypes";
import { ErrorCode, UserPermissions } from "@/global/types/backendTypes";
import { ITEM_UNITS } from "@/global/units";
import { ApiError } from "@/helpers/apiErrors";
import { addDays, getBusinessDate } from "@/helpers/dates";
import { getDocumentTotals, getSubOrderTotals, getVatDate } from "@/helpers/documentTotals";
import { findDocuments } from "@/helpers/documents";
import { parsePayload } from "@/helpers/validateRequest";
import { createArticle, updateArticle } from "@/mutations/articles";
import { createClient, updateClient } from "@/mutations/clients";
import {
  createCreditNote,
  createCreditNoteDocument,
  updateCreditNote,
} from "@/mutations/creditNotes";
import { createInvoice, createInvoiceDocument, updateInvoice } from "@/mutations/invoices";
import { createOffer, createOfferDocument, updateOffer } from "@/mutations/offers";
import { createOrder, updateOrder } from "@/mutations/orders";
import {
  createOverdueNotice,
  createOverdueNoticeDocument,
  updateOverdueNotice,
} from "@/mutations/overdueNotices";
import { findClient } from "@/queries/clients";
import { findDuplicateClients, findDuplicateOrders } from "@/queries/duplicates";
import { findOrder } from "@/queries/orders";
import { articleCreatePayload, articleUpdatePayload } from "@/schemas/articles";
import { clientPayload } from "@/schemas/clients";
import { Payload } from "@/schemas/common";
import {
  creditNoteCreatePayload,
  creditNoteUpdatePayload,
  invoiceCreatePayload,
  invoiceUpdatePayload,
  offerCreatePayload,
  offerUpdatePayload,
  orderCreatePayload,
  orderUpdatePayload,
  overdueNoticeCreatePayload,
  overdueNoticeUpdatePayload,
} from "@/schemas/orders";

import { RecordType, documentRecordTypes } from "./deletion";
import { CHANGES_ITEMS, Items, itemChanges, items, mergeItems } from "./items";
import { Links } from "./links";
import {
  PossibleDuplicateError,
  ToolConfig,
  assertFound,
  clientId,
  date,
  documentKind,
  id,
  orderId,
  positiveInteger,
  reject,
  text,
} from "./tool";

// The tools follow the forms of the web interface: a new record starts with the same values,
// and what a form requires is required here too, also where the API accepts more.
// The schemas of the API check everything once more, but cannot describe all fields to an assistant.

export type Change = "create" | "update" | "issue" | "delete";
type WriteToolConfig<Input extends z.ZodRawShape> = ToolConfig<Input> & {
  /** What the tool creates or issues: the assistant can delete it again for a while (see deletion.ts). */
  creates?: (input: z.output<z.ZodObject<Input>>) => RecordType;
};
type AddWriteTool = <Input extends z.ZodRawShape>(
  change: Change,
  name: string,
  config: WriteToolConfig<Input>,
  /** Returns the record as it is stored now; its id is logged. */
  write: (input: z.output<z.ZodObject<Input>>) => Promise<{ id: string | number }>,
) => void;

const optionalText = text.nullable().optional();
const numericId = positiveInteger();

/** Makes the fields of a create tool optional for an update tool, which changes only what it is given. */
const toUpdate = <Shape extends z.ZodRawShape>(shape: Shape) => z.object(shape).partial().shape;

function toPayload<Schema extends z.ZodType>(schema: Schema, value: unknown): Payload<Schema> {
  const { data, error } = parsePayload(schema, value, "arguments");
  if (error) throw error;
  return data as Payload<Schema>;
}

function assertChanges(changes: object) {
  if (Object.values(changes).every((value) => value === undefined)) {
    reject("There is nothing to change: pass at least one field besides the id");
  }
}

async function assertClient(id: string) {
  assertFound(await findClient(id), `There is no client ${id}`);
}

async function assertOrder(id: string) {
  assertFound(await findOrder(id, { withSubOrders: false }), `There is no order ${id}`);
}

interface SubOrderWithItems {
  id: number;
  order: Order;
  items: OrderItem[];
}

/** A stored offer, invoice, credit note or overdue notice with what belongs to it, in the order it was saved. */
async function findSubOrder<Entity extends { id: number }>(
  entity: EntityTarget<Entity>,
  id: number,
  relations: FindOptionsRelations<Entity>,
): Promise<Entity> {
  const where = { id } as FindOptionsWhere<Entity>;
  const order = Object.fromEntries(
    Object.keys(relations).map((relation) => [relation, { id: "ASC" }]),
  ) as FindOptionsOrder<Entity>;
  return assertFound(await getAppDataSource().manager.findOne(entity, { where, relations, order }));
}

/** Only for tools that create a record: without it, they refuse a possible duplicate. */
const confirmedNew = z
  .boolean()
  .optional()
  .describe(
    "Only true if this tool refused because of a possible duplicate and the user, whom you showed the existing ones, said that this is another one",
  );

const clientFields = {
  salutation: z.enum(ClientSalutation).exclude(["empty"]).nullable().optional(),
  first_name: optionalText,
  last_name: optionalText,
  company_name: optionalText,
  street_and_number: optionalText,
  postal_code: optionalText,
  city: optionalText,
  country: z.enum(["DE", "AT"]).optional().describe("Germany or Austria, by default DE"),
  email: optionalText,
  landline_phone: optionalText,
  mobile_phone: optionalText,
  birthday: date.nullable().optional(),
  reverse_vat: z
    .boolean()
    .optional()
    .describe("Whether the client owes the VAT itself (reverse charge), which needs a vat_id"),
  vat_id: optionalText,
  comment: optionalText.describe("Internal, not printed on documents"),
};

function assertClientName(client: Payload<typeof clientPayload>) {
  if (!client.first_name && !client.last_name && !client.company_name) {
    reject("A client needs a first name, last name or company name");
  }
}

const articleFields = {
  kind: z.enum(ArticleKind).describe("Artikel = billable, Hinweis = only a text"),
  title: text,
  description: text,
  unit: z
    .enum(ITEM_UNITS)
    .nullable()
    .optional()
    .describe("Required for an Artikel, not allowed for a Hinweis"),
  price: z
    .number()
    .nullable()
    .optional()
    .describe("Net in euros per unit, not allowed for a Hinweis"),
};

const orderFields = {
  client_id: clientId,
  title: text,
  description: optionalText,
  status: z.enum(OrderStatus),
  can_have_cash_discount: z
    .boolean()
    .describe("Whether the client gets a discount (Skonto) for paying early"),
  discount_duration: z.literal([3, 7, 14]).describe("Days to pay with the discount"),
  discount_percentage: z.number().min(0).max(100),
};

const createDocument = {
  [DocumentKind.offer]: createOfferDocument,
  [DocumentKind.invoice]: createInvoiceDocument,
  [DocumentKind.creditNote]: createCreditNoteDocument,
  [DocumentKind.overdueNotice]: createOverdueNoticeDocument,
};

const documentForeignKeys = {
  [DocumentKind.offer]: "offer_id",
  [DocumentKind.invoice]: "invoice_id",
  [DocumentKind.creditNote]: "credit_note_id",
  [DocumentKind.overdueNotice]: "overdue_notice_id",
};

/**
 * An assistant can repeat a call, e.g. when it did not get the answer, and the client must not get two offers.
 * The app allows several documents of an offer, so for these the assistant can insist.
 */
async function assertNotIssued(kind: DocumentKind, id: number, issueAgain: boolean) {
  const mayHaveSeveral = kind === DocumentKind.offer;
  if (issueAgain && mayHaveSeveral) return;
  const documents = await findDocuments(getAppDataSource(), kind, {
    [documentForeignKeys[kind]]: id,
  });
  if (documents.length === 0) return;
  const numbers = documents.map(({ document }) => document.id).join(", ");
  throw new ApiError(
    ErrorCode.DUPLICATE_DOCUMENT,
    409,
    `It was issued already: ${numbers}. ` +
      (mayHaveSeveral
        ? "Pass issue_again only if the user wants another document."
        : "To issue it again, delete that document first, or ask the user to if it is not from this chat."),
  );
}

const KEEPS_DOCUMENTS = "A document that was issued already stays as it is.";
const KEEPS_RENTAL_NOTE = `The item "${RENTAL_NOTE_TITLE}" keeps its percentage when the net sum changes (5 % above 1000 €, otherwise 10 %), so tell the user if it no longer fits.`;

const rentalNote = z
  .boolean()
  .default(true)
  .describe(
    `Whether to add the text "${RENTAL_NOTE_TITLE}" about the rent after four weeks as the last item, like the app does`,
  );

/** Items that were copied from another offer or invoice can have a note for the net sum of that one. */
function addRentalNote(items: Items): Items {
  const others = items.filter(
    ({ kind, title }) => kind !== ArticleKind.heading || title !== RENTAL_NOTE_TITLE,
  );
  return [
    ...others,
    { ...getAutomaticRentalNote(getInvoiceNetSum(others)), kind: ArticleKind.heading },
  ];
}

const offerFields = {
  description: optionalText,
  offer_date: date,
  offer_valid_until: date,
  status: z.enum(OfferStatus),
  items,
};

const invoiceFields = {
  description: optionalText,
  service_dates: z.array(date).min(1).describe("The days on which the work was done"),
  invoice_date: date,
  payment_target: date.describe("Until when the client should pay"),
  status: z.enum(PaymentStatus),
  items,
};

const issuedInvoiceIds = z
  .array(text)
  .min(1)
  .describe('The numbers of issued invoices of the same order, e.g. "2026-12-03"');

const creditNoteFields = {
  description: optionalText,
  referenced_invoice_document_ids: issuedInvoiceIds,
  credit_date: date,
  status: z.enum(PaymentStatus),
  items: items.describe(
    `${items.description} The prices are what the client gets back; they are stored as negative.`,
  ),
};

/** The client gets the prices back, so they are negative, whichever sign the assistant used. */
const negatePrices = (items: Items) =>
  items.map((item) =>
    item.kind === ArticleKind.item && item.price ? { ...item, price: -Math.abs(item.price) } : item,
  );

const overdueNoticeFields = {
  description: optionalText,
  invoice_documents: issuedInvoiceIds,
  notice_date: date,
  payments_until: date.describe("Payments until this day are taken into account"),
  payment_target: date.describe("Until when the client should pay"),
  notice_level: z.enum(OverdueNoticeLevel),
  payment_status: z.enum(OverdueNoticePaymentStatus),
  notice_costs: z.number().min(0).describe("In euros"),
  default_interest: z.number().min(0).nullable().optional().describe("In euros"),
};

/** The tools for users that allowed the assistant to change data. */
export function addWriteTools(addTool: AddWriteTool, links: Links) {
  /** The offer, invoice or credit note as it is stored now, with its total amounts and its page in the app. */
  async function describeSubOrder<Entity extends SubOrderWithItems>(
    entity: EntityTarget<Entity>,
    id: number,
    kind: DocumentKind,
    getDate: (subOrder: Entity) => string,
  ) {
    const stored = await findSubOrder(entity, id, {
      items: true,
      order: { client: true },
    } as FindOptionsRelations<Entity>);
    const { order, ...fields } = stored;
    return {
      ...fields,
      id,
      totals: getSubOrderTotals(stored.items, order.client, getDate(stored)),
      url: links.toSubOrder(order.id, kind, id),
    };
  }
  const describeOffer = (id: number) =>
    describeSubOrder(Offer, id, DocumentKind.offer, getVatDate.offer);
  const describeInvoice = (id: number) =>
    describeSubOrder(Invoice, id, DocumentKind.invoice, getVatDate.invoice);
  const describeCreditNote = (id: number) =>
    describeSubOrder(CreditNote, id, DocumentKind.creditNote, getVatDate.creditNote);

  addTool(
    "create",
    "create_client",
    {
      title: "Kunde anlegen",
      description:
        "Creates a client, who needs a first name, last name or company name. The address is printed on the documents, so ask for it too, and read the spelling of the name back to the user.",
      input: { ...clientFields, confirmed_new: confirmedNew },
      creates: () => "client",
      permission: UserPermissions.CLIENTS_EDIT,
    },
    async ({ confirmed_new, ...input }) => {
      const payload = toPayload(clientPayload, input);
      assertClientName(payload);
      const existing = confirmed_new ? [] : await findDuplicateClients(payload);
      if (existing.length > 0) {
        throw new PossibleDuplicateError(
          "There are clients with the same name, company or phone number. If the user means one of them, use it instead, and correct it with update_client if needed.",
          existing,
        );
      }
      return createClient(payload);
    },
  );
  addTool(
    "update",
    "update_client",
    {
      title: "Kunde ändern",
      description: `Changes the given fields of a client; null clears a field. ${KEEPS_DOCUMENTS}`,
      input: { id: clientId, ...clientFields },
      permission: UserPermissions.CLIENTS_EDIT,
    },
    async ({ id, ...changes }) => {
      assertChanges(changes);
      const payload = toPayload(clientPayload, changes);
      const stored = assertFound(await findClient(id), `There is no client ${id}`);
      assertClientName({ ...stored, ...payload } as Payload<typeof clientPayload>);
      return updateClient(id, payload);
    },
  );
  addTool(
    "create",
    "create_article",
    {
      title: "Artikel anlegen",
      description:
        "Creates an article of the price list, the template for the items of offers and invoices. Search for it first.",
      input: articleFields,
      creates: () => "article",
      permission: UserPermissions.ARTICLES_EDIT,
    },
    (input) => createArticle(toPayload(articleCreatePayload, input)),
  );
  addTool(
    "update",
    "update_article",
    {
      title: "Artikel ändern",
      description:
        "Changes the given fields of an article of the price list. The items of existing offers and invoices are copies, so they do not change.",
      input: { id: id.describe('The id of the article, e.g. "Art12"'), ...toUpdate(articleFields) },
      permission: UserPermissions.ARTICLES_EDIT,
    },
    async ({ id, ...changes }) => {
      assertChanges(changes);
      return updateArticle(id, toPayload(articleUpdatePayload, changes));
    },
  );
  addTool(
    "create",
    "create_order",
    {
      title: "Auftrag anlegen",
      description: "Creates an order of an existing client, without offers or invoices.",
      input: {
        ...orderFields,
        status: orderFields.status.default(OrderStatus.offer),
        can_have_cash_discount: orderFields.can_have_cash_discount.default(false),
        discount_duration: orderFields.discount_duration.default(7),
        discount_percentage: orderFields.discount_percentage.default(0),
        confirmed_new: confirmedNew,
      },
      creates: () => "order",
      permission: UserPermissions.ORDERS_CREATE_DELETE,
    },
    async ({ confirmed_new, ...input }) => {
      await assertClient(input.client_id);
      const payload = toPayload(orderCreatePayload, input);
      // also if an assistant repeats a call, e.g. when it did not get the answer
      const existing = confirmed_new ? [] : await findDuplicateOrders(payload);
      if (existing.length > 0) {
        throw new PossibleDuplicateError(
          "The client has orders with the same title. If the user means the same work, use that order instead.",
          existing,
        );
      }
      const order = await createOrder(payload);
      return { ...order, url: links.toOrder(order.id) };
    },
  );
  addTool(
    "update",
    "update_order",
    {
      title: "Auftrag ändern",
      description: `Changes the given fields of an order, e.g. its status. ${KEEPS_DOCUMENTS}`,
      input: { id: orderId, ...toUpdate(orderFields) },
      permission: UserPermissions.ORDERS_UPDATE,
    },
    async ({ id, ...changes }) => {
      assertChanges(changes);
      if (changes.client_id !== undefined) await assertClient(changes.client_id);
      await updateOrder(id, toPayload(orderUpdatePayload, changes));
      const order = assertFound(await findOrder(id, { withSubOrders: false }));
      return { ...order, url: links.toOrder(id) };
    },
  );
  addTool(
    "create",
    "create_offer",
    {
      title: "Angebot anlegen",
      description:
        "Creates an offer of an order, which can still be edited, and returns it with its totals. Only issue_document issues the document for the client.",
      input: {
        order_id: orderId,
        ...offerFields,
        offer_date: date.optional().describe("By default today"),
        offer_valid_until: date.optional().describe("By default 14 days after the offer_date"),
        status: offerFields.status.default(OfferStatus.initial),
        rental_note: rentalNote,
      },
      creates: () => "offer",
      permission: UserPermissions.SUB_ORDERS_EDIT,
    },
    async ({ rental_note, items, offer_date = getBusinessDate(), ...input }) => {
      await assertOrder(input.order_id);
      const offer = await createOffer(
        toPayload(offerCreatePayload, {
          ...input,
          offer_date,
          offer_valid_until: input.offer_valid_until ?? addDays(offer_date, 14),
          items: rental_note ? addRentalNote(items) : items,
        }),
      );
      return describeOffer(offer.id);
    },
  );
  addTool(
    "update",
    "update_offer",
    {
      title: "Angebot ändern",
      description: `Changes the given fields of an offer. ${CHANGES_ITEMS} ${KEEPS_RENTAL_NOTE} ${KEEPS_DOCUMENTS}`,
      input: {
        id: numericId.describe("The id of the offer in get_order, not the number of its document"),
        ...toUpdate(offerFields),
        ...itemChanges,
      },
      permission: UserPermissions.SUB_ORDERS_EDIT,
    },
    async ({ id, ...changes }) => {
      assertChanges(changes);
      const { items } = await findSubOrder(Offer, id, { items: true });
      await updateOffer(id, toPayload(offerUpdatePayload, mergeItems(items, changes)));
      return describeOffer(id);
    },
  );
  addTool(
    "create",
    "create_invoice",
    {
      title: "Rechnung anlegen",
      description:
        "Creates an invoice of an order, which can still be edited, and returns it with its totals. Only issue_document issues the document for the client.",
      input: {
        order_id: orderId,
        ...invoiceFields,
        invoice_date: date.optional().describe("By default today"),
        payment_target: date
          .optional()
          .describe("Until when the client should pay, by default 7 days after the invoice_date"),
        status: invoiceFields.status.default(PaymentStatus.initial),
        rental_note: rentalNote,
      },
      creates: () => "invoice",
      permission: UserPermissions.SUB_ORDERS_EDIT,
    },
    async ({ rental_note, items, invoice_date = getBusinessDate(), ...input }) => {
      await assertOrder(input.order_id);
      const invoice = await createInvoice(
        toPayload(invoiceCreatePayload, {
          ...input,
          invoice_date,
          payment_target: input.payment_target ?? addDays(invoice_date, 7),
          items: rental_note ? addRentalNote(items) : items,
        }),
      );
      return describeInvoice(invoice.id);
    },
  );
  addTool(
    "update",
    "update_invoice",
    {
      title: "Rechnung ändern",
      description: `Changes the given fields of an invoice, e.g. its status when it was paid. ${CHANGES_ITEMS} ${KEEPS_RENTAL_NOTE} ${KEEPS_DOCUMENTS}`,
      input: {
        id: numericId.describe(
          "The id of the invoice in get_order, not the number of its document",
        ),
        ...toUpdate(invoiceFields),
        ...itemChanges,
      },
      permission: UserPermissions.SUB_ORDERS_EDIT,
    },
    async ({ id, ...changes }) => {
      assertChanges(changes);
      const { items } = await findSubOrder(Invoice, id, { items: true });
      await updateInvoice(id, toPayload(invoiceUpdatePayload, mergeItems(items, changes)));
      return describeInvoice(id);
    },
  );
  addTool(
    "create",
    "create_credit_note",
    {
      title: "Gutschrift anlegen",
      description:
        "Creates a credit note for issued invoices of an order, which can still be edited, and returns it with its totals. Only issue_document issues the document for the client.",
      input: {
        order_id: orderId,
        ...creditNoteFields,
        credit_date: date.optional().describe("By default today"),
        status: creditNoteFields.status.default(PaymentStatus.initial),
      },
      creates: () => "credit_note",
      permission: UserPermissions.SUB_ORDERS_EDIT,
    },
    async ({ credit_date = getBusinessDate(), ...input }) => {
      await assertOrder(input.order_id);
      const creditNote = await createCreditNote(
        toPayload(creditNoteCreatePayload, {
          ...input,
          credit_date,
          items: negatePrices(input.items),
        }),
      );
      return describeCreditNote(creditNote.id);
    },
  );
  addTool(
    "update",
    "update_credit_note",
    {
      title: "Gutschrift ändern",
      description: `Changes the given fields of a credit note. ${CHANGES_ITEMS} ${KEEPS_DOCUMENTS}`,
      input: {
        id: numericId.describe(
          "The id of the credit note in get_order, not the number of its document",
        ),
        ...toUpdate(creditNoteFields),
        ...itemChanges,
      },
      permission: UserPermissions.SUB_ORDERS_EDIT,
    },
    async ({ id, ...changes }) => {
      assertChanges(changes);
      const stored = await findSubOrder(CreditNote, id, { items: true });
      const { items, ...fields } = mergeItems(stored.items, changes);
      await updateCreditNote(
        id,
        toPayload(creditNoteUpdatePayload, { ...fields, items: items && negatePrices(items) }),
      );
      return describeCreditNote(id);
    },
  );
  addTool(
    "create",
    "create_overdue_notice",
    {
      title: "Mahnung anlegen",
      description:
        "Creates an overdue notice for issued, unpaid invoices of an order, which can still be edited. It neither issues the document for the client, which issue_document does, nor changes the status of the invoices.",
      input: {
        order_id: orderId,
        ...overdueNoticeFields,
        notice_date: date.optional().describe("By default today"),
        payments_until: date
          .optional()
          .describe("Payments until this day are taken into account, by default the notice_date"),
        payment_target: date
          .optional()
          .describe("Until when the client should pay, by default 7 days after the notice_date"),
        notice_level: overdueNoticeFields.notice_level.default(OverdueNoticeLevel.first),
        payment_status: overdueNoticeFields.payment_status.default(
          OverdueNoticePaymentStatus.initial,
        ),
        notice_costs: overdueNoticeFields.notice_costs.default(0),
        default_interest: z.number().min(0).default(0).describe("In euros"),
      },
      creates: () => "overdue_notice",
      permission: UserPermissions.SUB_ORDERS_EDIT,
    },
    async ({ notice_date = getBusinessDate(), ...input }) => {
      await assertOrder(input.order_id);
      const overdueNotice = await createOverdueNotice(
        toPayload(overdueNoticeCreatePayload, {
          ...input,
          notice_date,
          payments_until: input.payments_until ?? notice_date,
          payment_target: input.payment_target ?? addDays(notice_date, 7),
        }),
      );
      return findSubOrder(OverdueNotice, overdueNotice.id, { invoice_documents: true });
    },
  );
  addTool(
    "update",
    "update_overdue_notice",
    {
      title: "Mahnung ändern",
      description: `Changes the given fields of an overdue notice; invoice_documents replaces the whole list. ${KEEPS_DOCUMENTS}`,
      input: {
        id: numericId.describe(
          "The id of the overdue notice in get_order, not the number of its document",
        ),
        ...toUpdate(overdueNoticeFields),
      },
      permission: UserPermissions.SUB_ORDERS_EDIT,
    },
    async ({ id, ...changes }) => {
      assertChanges(changes);
      return updateOverdueNotice(id, toPayload(overdueNoticeUpdatePayload, changes));
    },
  );
  addTool(
    "issue",
    "issue_document",
    {
      title: "Dokument erstellen",
      description:
        'Issues an offer, invoice, credit note or overdue notice: creates its document, which the client receives and which stays as it is now, and returns it with its number, totals and "url", where the user can see and print it; get_document_pdf returns its PDF file. The app assigns the number. Save all changes first and use it only when the user asks for it. It sends no email. An offer with the status "-" becomes "Ausgestellt" and an invoice with the status "-" becomes "Ausstehend"; no other status changes.',
      input: {
        kind: documentKind,
        id: numericId.describe(
          "The id of the offer, invoice, credit note or overdue notice in get_order",
        ),
        issue_again: z
          .boolean()
          .default(false)
          .describe(
            "Issues another document of an offer that has one already. An invoice, credit note or overdue notice can have only one.",
          ),
      },
      creates: ({ kind }) => documentRecordTypes[kind],
      permission: UserPermissions.DOCUMENTS_EDIT,
    },
    async ({ kind, id, issue_again }) => {
      await assertNotIssued(kind, id, issue_again);
      const document = await createDocument[kind](id);
      const where = { id: document.id };
      const issued = assertFound((await findDocuments(getAppDataSource(), kind, where))[0]);
      return {
        id: document.id,
        ...issued,
        totals: getDocumentTotals(issued),
        url: links.toDocument(kind, document.id),
      };
    },
  );
}
