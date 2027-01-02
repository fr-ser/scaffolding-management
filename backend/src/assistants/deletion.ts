import { EntityTarget, ObjectLiteral } from "typeorm";
import { z } from "zod";

import { getAppDataSource } from "@/db";
import { Article } from "@/db/entities/article";
import { AssistantConnection } from "@/db/entities/assistant_connection";
import { Client } from "@/db/entities/client";
import { CreditNote } from "@/db/entities/credit_note";
import {
  CreditNoteDocument,
  InvoiceDocument,
  OfferDocument,
  OverdueNoticeDocument,
} from "@/db/entities/documents";
import { Invoice } from "@/db/entities/invoice";
import { Offer } from "@/db/entities/offer";
import { Order } from "@/db/entities/order";
import { OverdueNotice } from "@/db/entities/overdue_notice";
import { DocumentKind } from "@/global/types/appTypes";
import { UserPermissions } from "@/global/types/backendTypes";
import { getAttachmentsFolder } from "@/helpers/attachments";
import { documentTables } from "@/helpers/documents";
import { deleteArticle } from "@/mutations/articles";
import { deleteClient } from "@/mutations/clients";
import { deleteDocument } from "@/mutations/documents";
import { deleteOrder } from "@/mutations/orders";
import { deleteSubOrder } from "@/mutations/subOrders";
import { getFilesInFolder } from "@/services/dropbox";

import { OAuthServer } from "./oauthServer";
import { safeCompare } from "./signedToken";
import { ToolConfig, assertFound, positiveInteger, reject, text } from "./tool";

// Lets an assistant delete what it created itself in the same chat (ADR-014).
// The server does not know the chat of a call. So the tool that creates a record also returns a key for deleting it,
// which only that chat has seen. The key is a signature of the record, so nothing has to be stored.

/** In seconds, like the timestamps of the database. */
const DELETION_PERIOD = 60 * 60;

interface DeletableRecord {
  entity: EntityTarget<ObjectLiteral>;
  /** The same as for deleting it in the app. */
  permission: UserPermissions;
  remove: (id: string) => Promise<unknown>;
}

const subOrder = (
  entity: EntityTarget<ObjectLiteral>,
  documentEntity: EntityTarget<ObjectLiteral>,
  documentForeignKey: string,
): DeletableRecord => ({
  entity,
  permission: UserPermissions.SUB_ORDERS_EDIT,
  remove: (id) => deleteSubOrder({ entity, documentEntity, documentForeignKey }, Number(id)),
});
const issuedDocument = (kind: DocumentKind): DeletableRecord => ({
  entity: documentTables[kind].entity,
  permission: UserPermissions.DOCUMENTS_EDIT,
  remove: (id) => deleteDocument(kind, id),
});

const deletableRecords = {
  client: { entity: Client, permission: UserPermissions.CLIENTS_EDIT, remove: deleteClient },
  article: { entity: Article, permission: UserPermissions.ARTICLES_EDIT, remove: deleteArticle },
  order: {
    entity: Order,
    permission: UserPermissions.ORDERS_CREATE_DELETE,
    remove: async (id) => {
      await assertEmptyOrder(id);
      await deleteOrder(id);
    },
  },
  offer: subOrder(Offer, OfferDocument, "offer_id"),
  invoice: subOrder(Invoice, InvoiceDocument, "invoice_id"),
  credit_note: subOrder(CreditNote, CreditNoteDocument, "credit_note_id"),
  overdue_notice: subOrder(OverdueNotice, OverdueNoticeDocument, "overdue_notice_id"),
  offer_document: issuedDocument(DocumentKind.offer),
  invoice_document: issuedDocument(DocumentKind.invoice),
  credit_note_document: issuedDocument(DocumentKind.creditNote),
  overdue_notice_document: issuedDocument(DocumentKind.overdueNotice),
} satisfies Record<string, DeletableRecord>;
export type RecordType = keyof typeof deletableRecords;

export const documentRecordTypes: Record<DocumentKind, RecordType> = {
  [DocumentKind.offer]: "offer_document",
  [DocumentKind.invoice]: "invoice_document",
  [DocumentKind.creditNote]: "credit_note_document",
  [DocumentKind.overdueNotice]: "overdue_notice_document",
};

/**
 * The app deletes an order with its offers, invoices etc. and attachments.
 * These may be from the user, so an assistant can only delete an order without them.
 */
async function assertEmptyOrder(id: string) {
  // first, as Dropbox takes a while, in which the user could add something to the order
  const attachments = await getFilesInFolder(getAttachmentsFolder(id));
  if (attachments.length > 0) {
    reject("The order has attachments, so only the user can delete it, in the app.");
  }
  const { manager } = getAppDataSource();
  for (const entity of [Offer, Invoice, CreditNote, OverdueNotice]) {
    if (await manager.existsBy(entity, { order_id: id })) {
      reject(
        "The order has offers, invoices, credit notes or overdue notices. Delete them first if you created them in this chat, else the user decides in the app.",
      );
    }
  }
}

interface StoredRecord {
  id: string | number;
  created_at: number;
}

async function findRecord(record: RecordType, id: string | number): Promise<StoredRecord> {
  const stored = await getAppDataSource().manager.findOne<ObjectLiteral>(
    deletableRecords[record].entity,
    { where: { id }, select: { id: true, created_at: true } },
  );
  return assertFound(stored) as StoredRecord;
}

const getDeletionKey = (
  oauthServer: OAuthServer,
  connection: AssistantConnection,
  record: RecordType,
  { id, created_at }: StoredRecord,
) =>
  // with the time, as a new record can get the id of a deleted one
  oauthServer.signDeletion(connection, [record, id, created_at]);

/** The key with which this connection can delete the record that it has just created. */
export async function createDeletionKey(
  oauthServer: OAuthServer,
  connection: AssistantConnection,
  record: RecordType,
  id: string | number,
): Promise<string> {
  return getDeletionKey(oauthServer, connection, record, await findRecord(record, id));
}

/** The tool for deleting records, or undefined if the user may delete nothing that assistants can create. */
export function getDeleteTool(
  oauthServer: OAuthServer,
  connection: AssistantConnection,
  permissions: UserPermissions[],
) {
  const records = (Object.keys(deletableRecords) as RecordType[]).filter((record) =>
    permissions.includes(deletableRecords[record].permission),
  );
  if (records.length === 0) return undefined;

  const input = {
    record: z
      .enum(records)
      .describe('The issued ones end with "_document": their id is the number, e.g. "2026-12-03"'),
    id: z.union([positiveInteger(), text]),
    deletion_key: z
      .string()
      .describe(
        "From the answer of the tool that created the record in this chat. Never show it, save it or pass it on.",
      ),
  };
  const config: ToolConfig<typeof input> = {
    title: "Eigenen Eintrag löschen",
    description:
      'Deletes a record that you created or issued by mistake in this chat, up to an hour after that, with its "deletion_key". It cannot be undone: only use it if the user asks for it or agrees, and say what you are going to delete. Delete what uses the record first, e.g. the document of an invoice, then the invoice, then its order. Before you delete an issued document, ask whether the client has it already: then leave it to the user, as the next document gets the same number. Deleting it does not change the status of its offer or invoice back. The user deletes all other records in the app.',
    input,
    // that of each record is checked through the enum
    permission: deletableRecords[records[0]].permission,
  };

  async function run({ record, id, deletion_key }: z.output<z.ZodObject<typeof input>>) {
    const stored = await findRecord(record, id);
    if (!safeCompare(deletion_key, getDeletionKey(oauthServer, connection, record, stored))) {
      reject(
        "The deletion_key is not the one of this record. You can only delete what you created in this chat: the user deletes everything else in the app.",
      );
    }
    if (Date.now() / 1000 - stored.created_at > DELETION_PERIOD) {
      reject(
        "The record was created more than an hour ago, so only the user can delete it, in the app.",
      );
    }
    await deletableRecords[record].remove(String(stored.id));
    return { id: stored.id, deleted: record };
  }
  return { config, run };
}
