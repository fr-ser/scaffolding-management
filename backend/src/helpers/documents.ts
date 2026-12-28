import { DataSource, EntityManager, EntityTarget, FindOptionsWhere, Like } from "typeorm";

import {
  CreditNoteDocument,
  InvoiceDocument,
  OfferDocument,
  OverdueNoticeDocument,
} from "@/db/entities/documents";
import { Order } from "@/db/entities/order";
import { OrderItem } from "@/db/entities/order_items";
import { DocumentKind } from "@/global/types/appTypes";
import { AnyDocument } from "@/global/types/backendTypes";
import { getBusinessDate } from "@/helpers/dates";
import { findFirstUnusedNumber } from "@/helpers/findFirstUnusedNumber";

type DocumentEntity = AnyDocument["document"];

/** The table and ID prefix of each document kind, and the relations a PDF needs. */
export const documentTables = {
  [DocumentKind.invoice]: { entity: InvoiceDocument, idPrefix: "", relations: { items: true } },
  [DocumentKind.offer]: { entity: OfferDocument, idPrefix: "A", relations: { items: true } },
  [DocumentKind.overdueNotice]: {
    entity: OverdueNoticeDocument,
    idPrefix: "M",
    relations: { invoice_documents: { items: true } },
  },
  [DocumentKind.creditNote]: {
    entity: CreditNoteDocument,
    idPrefix: "G",
    relations: { items: true },
  },
};

/** Collective PDFs contain the documents in this order. */
export const documentKinds = Object.keys(documentTables) as DocumentKind[];

/** Loads documents of one kind with everything their PDF needs. */
export async function findDocuments(
  { manager }: DataSource,
  kind: DocumentKind,
  where: FindOptionsWhere<DocumentEntity>,
): Promise<AnyDocument[]> {
  const { entity, relations } = documentTables[kind];
  const documents = await manager.find(entity as EntityTarget<DocumentEntity>, {
    where,
    relations,
  });
  return documents.map((document) => ({ kind, document }) as AnyDocument);
}

/** The first free ID of the month of the given date, e.g. "A2026-12-03" for an offer. */
export async function getNextDocumentId(
  manager: EntityManager,
  kind: DocumentKind,
  date: string,
): Promise<string> {
  const { entity, idPrefix } = documentTables[kind];
  const idStart = `${idPrefix}${date.substring(0, 7)}-`;
  const documentsOfTheMonth = await manager.find(entity as EntityTarget<DocumentEntity>, {
    select: { id: true },
    // the numbers of invoices with a prefix (e.g. "R2023-10-01") are used too
    where: { id: Like(`%${idStart}%`) },
  });
  const number = findFirstUnusedNumber(documentsOfTheMonth.map(({ id }) => id));
  return `${idStart}${String(number).padStart(2, "0")}`;
}

/** The data of the order and its client that every document duplicates (see `BaseDocument`). */
export function copyOrderData(order: Order) {
  const { client } = order;
  return {
    order_id: order.id,
    order_title: order.title,
    creation_date: getBusinessDate(),
    client_id: order.client_id,
    client_email: client.email,
    client_company_name: client.company_name,
    client_first_name: client.first_name,
    client_last_name: client.last_name,
    client_street_and_number: client.street_and_number,
    client_postal_code: client.postal_code,
    client_city: client.city,
    client_country: client.country || "DE",
    client_vat_id: client.vat_id,
    client_reverse_vat: client.reverse_vat ?? false,
  };
}

type ItemData = Pick<OrderItem, "kind" | "title" | "description" | "unit" | "price" | "amount">;

/** The items of a sub-order for its document, given by the foreign key, e.g. `{ offer_document_id: id }`. */
export function copyItems<ForeignKey extends object>(items: ItemData[], foreignKey: ForeignKey) {
  return items.map(({ kind, title, description, unit, price, amount }) => ({
    kind,
    title,
    description,
    unit,
    price,
    amount,
    ...foreignKey,
  }));
}
