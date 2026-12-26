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
  ATTACHMENTS_EDIT = "ATTACHMENTS_EDIT",
  CLIENTS_EDIT = "CLIENTS_EDIT",
  DATABASE_QUERY = "DATABASE_QUERY",
  /** Only shows the debug page in the frontend; its endpoints check `LOGS_VIEW` and `DATABASE_QUERY`. */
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
  FILE_UPLOAD_INVALID_COUNT = "FILE_UPLOAD_INVALID_COUNT",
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

/** How many rows a table of a major entity has and when its newest row was created. */
export interface DatabaseOverviewEntry {
  table: string;
  count: number;
  /** Unix seconds; null for an empty table. */
  last_created_at: number | null;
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
}

/** An IP address that a fail2ban jail blocks in the firewall. */
export interface Fail2banBan {
  ip: string;
  /** Unix seconds. */
  banned_since: number;
  /** Unix seconds; null for a permanent ban. */
  banned_until: number | null;
}

/** When a fail2ban jail bans an IP address and for how long. */
export interface Fail2banJailConfig {
  /** Failed logins within `find_time` that lead to a ban. */
  max_retry: number;
  /** The time window in which failed logins count, in seconds. */
  find_time: number;
  /** How long a (first) ban lasts, in seconds; null for permanent bans. */
  ban_time: number | null;
  /** Whether further bans of the same address last longer each time. */
  ban_time_increment: boolean;
  /** The longest ban that `ban_time_increment` leads to, in seconds; null without a limit. */
  max_ban_time: number | null;
  /** The IP addresses and networks that are never banned. */
  ignored_ips: string[];
}

/** A fail2ban jail, which bans IP addresses after too many failed logins of one kind (e.g. SSH). */
export interface Fail2banJail {
  name: string;
  /** Failed logins within the jail's time window, which count towards a ban. */
  currently_failed: number;
  /** Failed logins since fail2ban started. */
  total_failed: number;
  /** Bans since fail2ban started. */
  total_banned: number;
  /** The addresses of all current bans. */
  banned_ips: string[];
  /** The current bans with their times, the soonest to end first; null if there are too many to show each in detail. */
  bans: Fail2banBan[] | null;
  /** The configuration of the jail; null if it could not be read. */
  config: Fail2banJailConfig | null;
}

/** fail2ban on the server: not installed (e.g. in development), not running, or its jails. */
export type Fail2banStatus =
  | { state: "not_installed" }
  | { state: "not_running"; detail: string }
  | { state: "running"; jails: Fail2banJail[] };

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
