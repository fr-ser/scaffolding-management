import { DataSource, EntityTarget, ObjectLiteral } from "typeorm";

import { Client as DbClient } from "@/db/entities/client";
import { CreditNote as DbCreditNote } from "@/db/entities/credit_note";
import { InvoiceDocumentItem as DbInvoiceDocumentItem } from "@/db/entities/document_items";
import {
  CreditNoteDocument as DbCreditNoteDocument,
  InvoiceDocument as DbInvoiceDocument,
  OfferDocument as DbOfferDocument,
  OverdueNoticeDocument as DbOverdueNoticeDocument,
} from "@/db/entities/documents";
import { Invoice as DbInvoice } from "@/db/entities/invoice";
import { Offer as DbOffer } from "@/db/entities/offer";
import { Order as DbOrder } from "@/db/entities/order";
import { OverdueNotice as DbOverdueNotice } from "@/db/entities/overdue_notice";
import {
  ArticleKind,
  ClientSalutation,
  OfferStatus,
  OrderStatus,
  OverdueNoticeLevel,
  OverdueNoticePaymentStatus,
  PaymentStatus,
} from "@/global/types/appTypes";
import {
  Client,
  CreditNote,
  CreditNoteDocument,
  Invoice,
  InvoiceDocument,
  Offer,
  OfferDocument,
  Order,
  OverdueNotice,
  OverdueNoticeDocument,
} from "@/global/types/entities";

// Each factory builds an entity with valid defaults, overridden by the given fields.
// With a data source it also saves the entity, and new entities it depends on, like the order.

let lastId = 0;
function nextId() {
  return ++lastId;
}

/** Client and order IDs that never look like the ones the app generates (`K` or `A` + number) */
function uniqueTextId(prefix: string) {
  return `${prefix}-test-${nextId()}`;
}

async function save<T extends object>(
  target: EntityTarget<ObjectLiteral>,
  entity: T,
  dataSource?: DataSource,
): Promise<T> {
  if (dataSource) await dataSource.getRepository(target).save(entity);
  return entity;
}

/**
 * Saves an entity whose numeric ID the database generates, and so never collides with rows that
 * the app creates during a test. An entity that is not saved gets a unique ID instead.
 */
async function saveWithGeneratedId<T extends { id: number }>(
  target: EntityTarget<ObjectLiteral>,
  entity: Omit<T, "id"> & Partial<Pick<T, "id">>,
  dataSource?: DataSource,
): Promise<T> {
  if (!dataSource) return { id: nextId(), ...entity } as T;
  return (await dataSource.getRepository(target).save(entity)) as T;
}

/** The order of a sub-order: the given one, the stored one with the given ID, or a new one */
async function getSubOrderOrder(
  override: { order?: Order; order_id?: string },
  dataSource?: DataSource,
): Promise<Order> {
  if (override.order) return override.order;
  if (override.order_id && dataSource) {
    const stored = await dataSource.getRepository(DbOrder).findOneBy({ id: override.order_id });
    if (stored) return stored;
  }
  return getOrder(override.order_id ? { id: override.order_id } : {}, dataSource);
}

export function getClient(override: Partial<Client> = {}): Client {
  return {
    id: uniqueTextId("K"),
    created_at: 1,
    updated_at: 1,
    first_name: "First Name",
    last_name: "Last Name",
    salutation: ClientSalutation.mister_doctor,
    email: "email@local.com",
    landline_phone: "+49 1111",
    company_name: "Company",
    birthday: "2021-01-01",
    comment: "Comment",
    mobile_phone: "+49 222",
    postal_code: "postal code",
    city: "city",
    street_and_number: "street and number",
    country: "DE",
    reverse_vat: false,
    vat_id: undefined,
    ...override,
  };
}

export async function getOrder(override: Partial<Order> = {}, saveInDb?: DataSource) {
  const client = override.client ?? getClient(override.client_id ? { id: override.client_id } : {});
  await save(DbClient, client, saveInDb);

  return save(
    DbOrder,
    {
      id: uniqueTextId("A"),
      created_at: 1,
      updated_at: 1,
      status: OrderStatus.preparation,
      title: "Title",
      client_id: client.id,
      client,
      description: "Description",
      can_have_cash_discount: true,
      discount_duration: 1,
      discount_percentage: 2,
      ...override,
    },
    saveInDb,
  );
}

export async function getOffer(override: Partial<Offer> = {}, saveInDb?: DataSource) {
  const order = await getSubOrderOrder(override, saveInDb);
  return saveWithGeneratedId<Offer>(
    DbOffer,
    {
      created_at: 1,
      updated_at: 1,
      order_id: order.id,
      order,
      items: [],
      documents: [],
      status: OfferStatus.confirmed,
      description: "Description",
      offer_date: "2021-01-01",
      offer_valid_until: "2022-01-02",
      ...override,
    },
    saveInDb,
  );
}

export async function getInvoice(override: Partial<Invoice> = {}, saveInDb?: DataSource) {
  const order = await getSubOrderOrder(override, saveInDb);
  return saveWithGeneratedId<Invoice>(
    DbInvoice,
    {
      created_at: 1,
      updated_at: 1,
      order_id: order.id,
      order,
      items: [],
      documents: [],
      description: "Description",
      status: PaymentStatus.initial,
      invoice_date: "2021-01-01",
      payment_target: "2022-01-02",
      service_dates: ["2022-01-03"],
      ...override,
    },
    saveInDb,
  );
}

export async function getCreditNote(override: Partial<CreditNote> = {}, saveInDb?: DataSource) {
  const order = await getSubOrderOrder(override, saveInDb);
  return saveWithGeneratedId<CreditNote>(
    DbCreditNote,
    {
      created_at: 1,
      updated_at: 1,
      order_id: order.id,
      order,
      items: [],
      description: "Description",
      status: PaymentStatus.initial,
      credit_date: "2021-01-01",
      referenced_invoice_document_ids: [],
      ...override,
    },
    saveInDb,
  );
}

export async function getOverdueNotice(
  override: Partial<OverdueNotice> = {},
  saveInDb?: DataSource,
) {
  const order = await getSubOrderOrder(override, saveInDb);
  return saveWithGeneratedId<OverdueNotice>(
    DbOverdueNotice,
    {
      created_at: 1,
      updated_at: 1,
      order_id: order.id,
      order,
      invoice_documents: [],
      documents: [],
      description: "Description",
      notice_date: "2021-01-01",
      payments_until: "2022-01-02",
      payment_target: "2022-01-03",
      payment_status: OverdueNoticePaymentStatus.initial,
      notice_level: OverdueNoticeLevel.first,
      notice_costs: 1,
      default_interest: 2,
      ...override,
    },
    saveInDb,
  );
}

// Documents. Their client and order fields are a snapshot, so they do not need to match the order.
// The PDF snapshot tests render these defaults: changing them requires new snapshot PDFs.

/**
 * The source of a document: a placeholder for the given ID (the caller saved it already),
 * or a new one on the document's order.
 */
async function getDocumentSource<T extends { id: number; order_id: string }>(
  sourceId: number | undefined,
  orderId: string | undefined,
  create: (override: { order_id?: string }) => Promise<T>,
): Promise<{ id: number; order_id: string }> {
  if (sourceId) return { id: sourceId, order_id: orderId ?? "order_id" };
  return create(orderId ? { order_id: orderId } : {});
}

function getDocumentBase(orderId: string) {
  return {
    id: "document_id",
    created_at: 1,
    updated_at: 1,
    creation_date: "1992-12-12",
    client_id: "client_id",
    client_email: "client@mail.com",
    client_company_name: "client_company_name",
    client_first_name: "client_first_name",
    client_last_name: "client_last_name",
    client_street_and_number: "client_street_and_number",
    client_postal_code: "client_postal_code",
    client_city: "client_city",
    client_country: "DE",
    client_reverse_vat: false,
    client_vat_id: undefined,
    order_title: "order_title",
    order_id: orderId,
  };
}

function getDocumentItems<K extends string>(documentKey: K) {
  const reference = { [documentKey]: "document_id" } as Record<K, string>;
  return [
    {
      ...reference,
      id: 1,
      kind: ArticleKind.heading,
      title: "title1",
      description: "description1",
    },
    {
      ...reference,
      id: 2,
      kind: ArticleKind.item,
      title: "title2",
      description: "description2",
      unit: "unit",
      price: 10,
      amount: 100,
    },
  ];
}

export async function getOfferDocument(
  override: Partial<OfferDocument> = {},
  saveInDb?: DataSource,
): Promise<OfferDocument> {
  const offer = await getDocumentSource(override.offer_id, override.order_id, (orderOverride) =>
    getOffer(orderOverride, saveInDb),
  );
  return save(
    DbOfferDocument,
    {
      ...getDocumentBase(offer.order_id),
      offer_id: offer.id,
      items: getDocumentItems("offer_document_id"),
      offer_date: "1993-12-12",
      offer_valid_until: "1995-12-12",
      ...override,
    },
    saveInDb,
  );
}

export async function getInvoiceDocument(
  override: Partial<InvoiceDocument> = {},
  saveInDb?: DataSource,
): Promise<InvoiceDocument> {
  const invoice = await getDocumentSource(override.invoice_id, override.order_id, (orderOverride) =>
    getInvoice(orderOverride, saveInDb),
  );
  return save(
    DbInvoiceDocument,
    {
      ...getDocumentBase(invoice.order_id),
      invoice_id: invoice.id,
      items: getDocumentItems("invoice_document_id"),
      service_dates: ["1993-12-12", "1994-12-13"],
      payment_target: "1995-12-12",
      invoice_date: "1994-12-12",
      can_have_cash_discount: false,
      discount_duration: 0,
      discount_percentage: 0,
      ...override,
    },
    saveInDb,
  );
}

/**
 * Saves an invoice document with one item, complete enough for an e-invoice.
 * The items of the other document factories are not saved, as nothing cascades to them.
 */
export async function saveEInvoiceDocument(
  dataSource: DataSource,
  override: Partial<InvoiceDocument> = {},
  unit = "m²",
): Promise<InvoiceDocument> {
  const document = await getInvoiceDocument(
    { client_postal_code: "12345", service_dates: ["2024-01-01"], items: [], ...override },
    dataSource,
  );
  await dataSource.manager.insert(DbInvoiceDocumentItem, {
    invoice_document_id: document.id,
    kind: ArticleKind.item,
    title: "Work",
    description: "Work description",
    unit,
    price: 10,
    amount: 2,
  });
  return document;
}

export async function getCreditNoteDocument(
  override: Partial<CreditNoteDocument> = {},
  saveInDb?: DataSource,
): Promise<CreditNoteDocument> {
  const creditNote = await getDocumentSource(
    override.credit_note_id,
    override.order_id,
    (orderOverride) => getCreditNote(orderOverride, saveInDb),
  );
  return save(
    DbCreditNoteDocument,
    {
      ...getDocumentBase(creditNote.order_id),
      credit_note_id: creditNote.id,
      items: [],
      credit_date: "1994-12-12",
      ...override,
    },
    saveInDb,
  );
}

export async function getOverdueNoticeDocument(
  override: Partial<OverdueNoticeDocument> = {},
  saveInDb?: DataSource,
): Promise<OverdueNoticeDocument> {
  const overdueNotice = await getDocumentSource(
    override.overdue_notice_id,
    override.order_id,
    (orderOverride) => getOverdueNotice(orderOverride, saveInDb),
  );
  const invoiceDocuments = override.invoice_documents ?? [
    await getInvoiceDocument({ order_id: overdueNotice.order_id }, saveInDb),
  ];
  return save(
    DbOverdueNoticeDocument,
    {
      ...getDocumentBase(overdueNotice.order_id),
      overdue_notice_id: overdueNotice.id,
      notice_level: OverdueNoticeLevel.first,
      notice_date: "1993-12-12",
      payments_until: "1994-12-12",
      payment_target: "1995-12-12",
      notice_costs: 55,
      default_interest: 2.5,
      invoice_documents: invoiceDocuments,
      ...override,
    },
    saveInDb,
  );
}
