import type { DocumentKind } from "./appTypes";
import type {
  CreditNoteDocument,
  InvoiceDocument,
  OfferDocument,
  OverdueNoticeDocument,
} from "./entities";

export enum UserPermissions {
  ARTICLES_EDIT = "ARTICLES_EDIT",
  ARTICLES_VIEW = "ARTICLES_VIEW",
  /** Connect an AI assistant, which can then read what the user may see and, if allowed, change what they may change. */
  ASSISTANTS_CONNECT = "ASSISTANTS_CONNECT",
  /** List and disconnect the AI assistants of all users. */
  ASSISTANTS_MANAGE = "ASSISTANTS_MANAGE",
  ATTACHMENTS_EDIT = "ATTACHMENTS_EDIT",
  CLIENTS_EDIT = "CLIENTS_EDIT",
  /** See how many records there are and who used the app last, without their data. */
  DATABASE_OVERVIEW_VIEW = "DATABASE_OVERVIEW_VIEW",
  /** Run read-only SQL queries, which can read every table, on the debug page or through an AI assistant. */
  DATABASE_QUERY = "DATABASE_QUERY",
  /** Only shows the debug page in the frontend; its endpoints check the permissions of their own data. */
  DEBUG_PAGE_VIEW = "DEBUG_PAGE_VIEW",
  DOCUMENTS_EDIT = "DOCUMENTS_EDIT",
  DOCUMENTS_SEND_EMAIL = "DOCUMENTS_SEND_EMAIL",
  DOCUMENTS_VIEW = "DOCUMENTS_VIEW",
  ORDERS_CREATE_DELETE = "ORDERS_CREATE_DELETE",
  ORDERS_UPDATE = "ORDERS_UPDATE",
  SUB_ORDERS_EDIT = "SUB_ORDERS_EDIT",
  SUB_ORDERS_VIEW = "SUB_ORDERS_VIEW",
  LOGS_VIEW = "LOGS_VIEW",
}

/** A document in the list of documents, without its items. */
export type DocumentListEntry = AnyDocument["document"] & {
  /** The total amount including the VAT, and for an overdue notice its costs. */
  gross_amount: number;
};

export interface PaginationResponse<T> {
  data: T[];
  totalCount: number;
}

export enum ErrorCode {
  INVALID_FILE_NAME = "INVALID_FILE_NAME",
  ENTITY_NOT_FOUND = "ENTITY_NOT_FOUND",
  FK_CONSTRAINT_DOCUMENT = "FK_CONSTRAINT_DOCUMENT",
  FK_CONSTRAINT_ORDER = "FK_CONSTRAINT_ORDER",
  FK_CONSTRAINT_OVERDUE_NOTICE = "FK_CONSTRAINT_OVERDUE_NOTICE",
  FK_CONSTRAINT_CREDIT_NOTE_DOCUMENT = "FK_CONSTRAINT_CREDIT_NOTE_DOCUMENT",
  PDF_NO_DOCUMENTS_SELECTED = "PDF_NO_DOCUMENTS_SELECTED",
  PDF_NOT_ALL_DOCUMENTS_FOUND = "PDF_NOT_ALL_DOCUMENTS_FOUND",
  PDF_TOO_MANY_DOCUMENTS_SELECTED = "PDF_TOO_MANY_DOCUMENTS_SELECTED",
  DUPLICATE_DOCUMENT = "DUPLICATE_DOCUMENT",
  POSSIBLE_DUPLICATE = "POSSIBLE_DUPLICATE",
  REVERSE_CHARGE_VAT_ID_REQUIRED = "REVERSE_CHARGE_VAT_ID_REQUIRED",
  INVALID_INVOICE = "INVALID_INVOICE",
  INVALID_CREDIT_NOTE = "INVALID_CREDIT_NOTE",
  CREDIT_NOTE_INVOICE_NOT_FOUND = "CREDIT_NOTE_INVOICE_NOT_FOUND",
  INVALID_OVERDUE_NOTICE = "INVALID_OVERDUE_NOTICE",
  OVERDUE_NOTICE_INVOICE_NOT_FOUND = "OVERDUE_NOTICE_INVOICE_NOT_FOUND",
  INVALID_DATE = "INVALID_DATE",
  INVALID_ITEM = "INVALID_ITEM",
  BLANK_STRING = "BLANK_STRING",
  INVALID_PAYLOAD = "INVALID_PAYLOAD",
  INVALID_SQL = "INVALID_SQL",
  PAYLOAD_TOO_LARGE = "PAYLOAD_TOO_LARGE",
  ROUTE_NOT_FOUND = "ROUTE_NOT_FOUND",
  INTERNAL = "INTERNAL",
  WRONG_ROLE = "WRONG_ROLE",
}

export type SaveDocumentsAsPdfPayload = { kind: DocumentKind; id: string }[];
export interface SendDocumentsAsEMail {
  kind: DocumentKind;
  id: string;
  recipient: string;
  subject: string;
  message: string;
  attachmentName: string;
}

export type AnyDocument =
  | {
      kind: DocumentKind.invoice;
      document: InvoiceDocument;
    }
  | {
      kind: DocumentKind.offer;
      document: OfferDocument;
    }
  | {
      kind: DocumentKind.overdueNotice;
      document: OverdueNoticeDocument;
    }
  | {
      kind: DocumentKind.creditNote;
      document: CreditNoteDocument;
    };

export interface DropboxFile {
  name: string;
  link: string;
}

/** The result of a read-only SQL query (`POST /api/sql`). */
export interface SqlQueryResult {
  columns: string[];
  rows: unknown[][];
  /** The query returned more rows than the limit, which were left out. */
  truncated: boolean;
}

/** How many rows a table of a major entity has and when a row was last created or changed. */
export interface DatabaseOverviewEntry {
  table: string;
  count: number;
  /** The latest creation or edit in Unix seconds; null for an empty table. */
  last_updated_at: number | null;
}

/** The device of the latest page load of a user (see the `/api/users/device` route). */
export interface LastPageLoadEntry {
  user_name: string;
  /** The first page load, in Unix seconds. */
  created_at: number;
  /** The latest page load, in Unix seconds. */
  updated_at: number;
  /** null where the user agent tells nothing */
  device_type: string | null;
  os: string | null;
  browser: string | null;
  /** in CSS pixels, like the window size */
  screen_width: number;
  screen_height: number;
  window_width: number;
  window_height: number;
  pixel_ratio: number;
  touch_points: number;
  user_agent: string | null;
  /** The latest use of an AI assistant that the user connected, or null without a connected one */
  last_assistant_use: {
    client_name: string;
    /** in Unix seconds, to the minute */
    last_use: number;
  } | null;
}

/** A fail2ban jail, which bans IP addresses after too many failed logins of one kind (e.g. SSH), in the words of fail2ban. */
export interface Fail2banJail {
  name: string;
  /** What `fail2ban-client` prints about the failed logins and bans. */
  status: string;
  /** The lines of the configuration files that apply to the jail; null if they could not be read. */
  settings: string | null;
}

/** fail2ban on the server: not installed (e.g. in development), not running, or its jails. */
export type Fail2banStatus =
  | { state: "not_installed" }
  | { state: "not_running"; detail: string }
  | { state: "running"; jails: Fail2banJail[] };

/** What the page that asks the user to allow the access of an AI assistant shows. */
export interface AssistantAccessRequest {
  /** As the assistant names itself, so it proves nothing. */
  clientName: string;
  /** Where the access goes to. */
  redirectHost: string;
  /** Leads back to the assistant without access. */
  cancelUrl: string;
  /** The login that the assistant gets the access of. */
  userName: string;
}

/** An AI assistant that a user connected. */
export interface AssistantConnectionEntry {
  id: string;
  /** The start of the id, which the log shows. */
  shortId: string;
  clientName: string;
  userName: string;
  /** Whether it may also create and change data. */
  canWrite: boolean;
  /** Unix seconds */
  createdAt: number;
  /** Unix seconds */
  lastUse: number;
}

/** The AI assistants that still have access. */
export interface AssistantConnections {
  /** The address to connect an assistant with. */
  mcpUrl: string;
  connections: AssistantConnectionEntry[];
}

export interface UserData {
  name: string;
  permissions: UserPermissions[];
}

/**
 * What only the browser knows about the device, in CSS pixels, which the frontend sends once per page load
 * so that the backend can log it with the user agent.
 */
export interface ClientDevice {
  screenWidth: number;
  screenHeight: number;
  windowWidth: number;
  windowHeight: number;
  pixelRatio: number;
  touchPoints: number;
}
