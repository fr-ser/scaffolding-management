import { type OrderReportType, ReportType } from "./types";
import axios from "axios";
import type { LocationQuery } from "vue-router";

import { neverFunction } from "@/global/helpers";
import { DocumentKind } from "@/global/types/appTypes";
import type {
  AssistantAccessRequest,
  AssistantConnections,
  ClientDevice,
  DatabaseOverviewEntry,
  DropboxFile,
  ErrorCode,
  Fail2banStatus,
  LastPageLoadEntry,
  OpenInvoice,
  PaginationResponse,
  SaveDocumentsAsPdfPayload,
  SendDocumentsAsEMail,
  SqlQueryResult,
  UserData,
} from "@/global/types/backendTypes";
import type {
  ArticleCreate,
  ArticleUpdate,
  ClientCreate,
  ClientUpdate,
  CreditNoteCreate,
  CreditNoteUpdate,
  InvoiceCreate,
  InvoiceUpdate,
  OfferCreate,
  OfferUpdate,
  OrderCreate,
  OrderUpdate,
  OverdueNoticeCreate,
  OverdueNoticeUpdate,
} from "@/global/types/dataEditTypes";
import {
  type Article,
  type Client,
  type CreditNote,
  type CreditNoteDocument,
  type DetailedOrder,
  type Invoice,
  type InvoiceDocument,
  type Offer,
  type OfferDocument,
  type Order,
  type OverdueNotice,
  type OverdueNoticeDocument,
} from "@/global/types/entities";

function getUrlEntityForKind(kind: DocumentKind): string {
  if (kind === DocumentKind.invoice) {
    return "invoices";
  } else if (kind === DocumentKind.overdueNotice) {
    return "overdue_notices";
  } else if (kind === DocumentKind.offer) {
    return "offers";
  } else if (kind === DocumentKind.creditNote) {
    return "credit_notes";
  } else return neverFunction(kind);
}

const axiosInstance = axios.create({
  withCredentials: true,
});

export async function getArticles(
  parameters = {} as { search?: string; take?: number },
): Promise<PaginationResponse<Article>> {
  const response = await axiosInstance.get("/api/articles", { params: parameters });
  return response.data;
}
export async function updateArticle(id: string, article: ArticleUpdate): Promise<Article> {
  const response = await axiosInstance.patch(`/api/articles/${id}`, article);
  return response.data;
}
export async function createArticle(article: ArticleCreate): Promise<Article> {
  const response = await axiosInstance.post(`/api/articles/`, article);
  return response.data;
}
export async function deleteArticle(id: string): Promise<void> {
  await axiosInstance.delete(`/api/articles/${id}`);
}

export async function getClients(
  parameters = {} as { search?: string; take?: number },
): Promise<PaginationResponse<Client>> {
  const response = await axiosInstance.get("/api/clients", { params: parameters });
  return response.data;
}

export async function getClient(id: string): Promise<Client> {
  const response = await axiosInstance.get(`/api/clients/${id}`);
  return response.data;
}

export async function deleteClient(id: string): Promise<void> {
  await axiosInstance.delete(`/api/clients/${id}`);
}

export async function createClient(client: ClientCreate): Promise<Client> {
  const response = await axiosInstance.post(`/api/clients`, client);
  return response.data;
}

export async function updateClient(id: string, client: ClientUpdate): Promise<Client> {
  const response = await axiosInstance.patch(`/api/clients/${id}`, client);
  return response.data;
}

export async function getOrders(
  parameters = {} as {
    search?: string;
    take?: number;
    detailed?: true;
    clientId?: string;
  },
): Promise<PaginationResponse<Order>> {
  const response = await axiosInstance.get(`/api/orders`, { params: parameters });
  return response.data;
}

export async function getOrderReport(
  reportType: OrderReportType,
  parameters = {} as {
    take?: number;
  },
): Promise<PaginationResponse<DetailedOrder>> {
  let url = "";
  if (reportType === ReportType.overdueOrders) {
    url = `/api/orders/reports/overdue-orders`;
  } else if (reportType === ReportType.preparedOrders) {
    url = `/api/orders/reports/prepared-orders`;
  } else {
    neverFunction(reportType);
  }
  const response = await axiosInstance.get(url, { params: parameters });
  return response.data;
}

export async function getOpenInvoices(
  parameters = {} as { take?: number },
): Promise<PaginationResponse<OpenInvoice>> {
  const response = await axiosInstance.get("/api/orders/reports/open-invoices", {
    params: parameters,
  });
  return response.data;
}

export async function getOrder(id: string): Promise<Order> {
  const response = await axiosInstance.get(`/api/orders/${id}`);
  return response.data;
}
export async function deleteOrder(id: string) {
  const response = await axiosInstance.delete(`/api/orders/${id}`);
  return response.data;
}
export async function createOrder(order: OrderCreate): Promise<Order> {
  const response = await axiosInstance.post(`/api/orders/`, order);
  return response.data;
}
export async function updateOrder(id: string, order: OrderUpdate): Promise<Order> {
  const response = await axiosInstance.patch(`/api/orders/${id}`, order);
  return response.data;
}

export async function createOffer(offer: OfferCreate): Promise<Offer> {
  const response = await axiosInstance.post(`/api/orders/offers/`, offer);
  return response.data;
}

export async function updateOffer(id: number, offer: OfferUpdate): Promise<Offer> {
  const response = await axiosInstance.patch(`/api/orders/offers/${id}`, offer);
  return response.data;
}

export async function createInvoice(invoice: InvoiceCreate): Promise<Invoice> {
  const response = await axiosInstance.post(`/api/orders/invoices/`, invoice);
  return response.data;
}

export async function updateInvoice(id: number, invoice: InvoiceUpdate): Promise<Invoice> {
  const response = await axiosInstance.patch(`/api/orders/invoices/${id}`, invoice);
  return response.data;
}

export async function createCreditNote(creditNote: CreditNoteCreate): Promise<CreditNote> {
  const response = await axiosInstance.post(`/api/orders/credit_notes/`, creditNote);
  return response.data;
}

export async function updateCreditNote(
  id: number,
  creditNote: CreditNoteUpdate,
): Promise<CreditNote> {
  const response = await axiosInstance.patch(`/api/orders/credit_notes/${id}`, creditNote);
  return response.data;
}

export async function createOverdueNotice(
  overdue_notice: OverdueNoticeCreate,
): Promise<OverdueNotice> {
  const response = await axiosInstance.post(`/api/orders/overdue_notices/`, overdue_notice);
  return response.data;
}

export async function updateOverdueNotice(
  id: number,
  overdueNotice: OverdueNoticeUpdate,
): Promise<OverdueNotice> {
  const response = await axiosInstance.patch(`/api/orders/overdue_notices/${id}`, overdueNotice);
  return response.data;
}

export async function getDocuments(
  parameters = {} as { search?: string; take?: number },
): Promise<
  PaginationResponse<OfferDocument | OverdueNoticeDocument | InvoiceDocument | CreditNoteDocument>
> {
  const response = await axiosInstance.get(`/api/documents`, { params: parameters });
  return response.data;
}

export async function getDocumentsByOrder(
  orderId: string,
  parameters = {} as { kind?: DocumentKind; withItems: boolean; unpaid?: boolean },
): Promise<(OfferDocument | OverdueNoticeDocument | InvoiceDocument | CreditNoteDocument)[]> {
  const response = await axiosInstance.get(`/api/orders/${orderId}/documents`, {
    params: parameters,
  });
  return response.data;
}

export async function getInvoiceDocument(id: string): Promise<InvoiceDocument> {
  const response = await axiosInstance.get(`/api/documents/invoices/${id}`);
  return response.data;
}
export async function getCreditNoteDocument(id: string): Promise<CreditNoteDocument> {
  const response = await axiosInstance.get(`/api/documents/credit_notes/${id}`);
  return response.data;
}
export async function getOfferDocument(id: string): Promise<OfferDocument> {
  const response = await axiosInstance.get(`/api/documents/offers/${id}`);
  return response.data;
}
export async function getOverdueNoticeDocument(id: string): Promise<OverdueNoticeDocument> {
  const response = await axiosInstance.get(`/api/documents/overdue_notices/${id}`);
  return response.data;
}

export async function createDocumentBySubOrder(
  id: number,
  kind: DocumentKind,
): Promise<OverdueNoticeDocument | InvoiceDocument | OfferDocument> {
  const response = await axiosInstance.post(
    `/api/orders/${getUrlEntityForKind(kind)}/${id}/documents`,
  );
  return response.data;
}

export async function getDocumentsBySubOrder(
  subOrderId: number,
  kind: DocumentKind,
): Promise<Array<OverdueNoticeDocument | InvoiceDocument | OfferDocument>> {
  const response = await axiosInstance.get(
    `/api/orders/${getUrlEntityForKind(kind)}/${subOrderId}/documents`,
  );
  return response.data;
}
export async function deleteSubOrder(subOrderId: number, kind: DocumentKind): Promise<void> {
  await axiosInstance.delete(`/api/orders/${getUrlEntityForKind(kind)}/${subOrderId}`);
}

export async function deleteDocument(id: string, kind: DocumentKind): Promise<void> {
  await axiosInstance.delete(`/api/documents/${getUrlEntityForKind(kind)}/${id}`);
}

export async function getDocumentPdf(payload: SaveDocumentsAsPdfPayload): Promise<Blob> {
  const response = await axiosInstance.post(`/api/documents/pdf-download`, payload, {
    responseType: "arraybuffer",
    transformResponse: [
      (data: ArrayBuffer, headers) =>
        String(headers["content-type"] ?? "").includes("application/json")
          ? JSON.parse(new TextDecoder().decode(data))
          : new Blob([data], { type: String(headers["content-type"] ?? "application/pdf") }),
    ],
  });
  return response.data;
}

export async function sendDocumentAsEmail(
  payload: SendDocumentsAsEMail,
  additionalAttachments: File[] = [],
) {
  const formData = new FormData();
  formData.append("payload", JSON.stringify(payload));
  for (const file of additionalAttachments) {
    formData.append("additional-attachments", file);
  }

  await axiosInstance.post(`/api/documents/send-email`, formData, {
    headers: {
      "Content-Type": "multipart/form-data",
    },
  });
}

export async function getOrderAttachments(id: string) {
  const response = await axiosInstance.get(`/api/orders/${id}/attachments`);
  return response.data as DropboxFile[];
}

export async function deleteOrderAttachment(orderId: string, fileName: string) {
  await axiosInstance.delete(`/api/orders/${orderId}/attachments/${encodeURIComponent(fileName)}`);
}

export async function getUserData() {
  const response = await axiosInstance.get(`/api/users`);
  return response.data as UserData;
}

/** Lets the backend log the device, which the app does once per page load. */
export async function reportDevice(): Promise<void> {
  const device: ClientDevice = {
    screenWidth: window.screen.width,
    screenHeight: window.screen.height,
    windowWidth: window.innerWidth,
    windowHeight: window.innerHeight,
    pixelRatio: window.devicePixelRatio,
    touchPoints: navigator.maxTouchPoints,
  };
  await axiosInstance.post("/api/users/device", device);
}

/** Makes the server reject the next page load, so the browser forgets the login (see `logoutChallenge`). */
export async function logout(): Promise<void> {
  await axiosInstance.post("/api/users/logout");
}

/** The minimum level of the log lines to keep: `warn` keeps warnings and errors. */
export type LogLevel = "warn" | "error";

export interface LogFilter {
  level?: LogLevel;
  grep?: string;
  exclude?: string;
  ignoreCase?: boolean;
  context?: number;
  tail?: number;
}

/** URL of the application and cron log combined, filtered on the server (see the `/api/logs` route). */
export function getLogsUrl(filter: LogFilter, options: { download?: boolean } = {}): string {
  const params = new URLSearchParams();
  if (filter.level) params.set("level", filter.level);
  if (filter.grep) params.set("grep", filter.grep);
  if (filter.exclude) params.set("exclude", filter.exclude);
  if (filter.ignoreCase) params.set("ignoreCase", "true");
  if (filter.context !== undefined) params.set("context", String(filter.context));
  if (filter.tail !== undefined) params.set("tail", String(filter.tail));
  if (options.download) params.set("download", "true");
  const query = params.toString();
  return query ? `/api/logs?${query}` : "/api/logs";
}

export async function getLogs(filter: LogFilter): Promise<string> {
  // as text: a log that looks like JSON must not be parsed
  const response = await axiosInstance.get(getLogsUrl(filter), { responseType: "text" });
  return response.data;
}

/** Runs a read-only SQL query on the server (see the `/api/sql` route). */
export async function runSqlQuery(sql: string): Promise<SqlQueryResult> {
  const response = await axiosInstance.post("/api/sql", { sql });
  return response.data;
}

/** The count and newest creation time of each major entity (see the `/api/database` route). */
export async function getDatabaseOverview(): Promise<DatabaseOverviewEntry[]> {
  const response = await axiosInstance.get("/api/database/overview");
  return response.data;
}

/** The latest page load of each user, the most recent first (see the `/api/database` route). */
export async function getLastPageLoads(): Promise<LastPageLoadEntry[]> {
  const response = await axiosInstance.get("/api/database/last-page-loads");
  return response.data;
}

/** The jails and bans of fail2ban on the server (see the `/api/fail2ban` route). */
export async function getFail2banStatus(): Promise<Fail2banStatus> {
  const response = await axiosInstance.get("/api/fail2ban/status");
  return response.data;
}

/** What an AI assistant asks for, with the query it opened the page with. */
export async function getAssistantAccessRequest(
  query: LocationQuery,
): Promise<AssistantAccessRequest> {
  const response = await axiosInstance.get("/api/oauth/authorization", { params: query });
  return response.data;
}

/** Allows the access; returns the address that leads back to the assistant. */
export async function allowAssistantAccess(
  query: LocationQuery,
  canWrite: boolean,
): Promise<string> {
  // the choice comes last, as the query is from the assistant
  const payload = { ...query, allow_write: canWrite };
  const response = await axiosInstance.post("/api/oauth/authorization", payload);
  return response.data.redirectTo;
}

/** The AI assistants of all users that still have access (see the `/api/oauth/connections` route). */
export async function getAssistantConnections(): Promise<AssistantConnections> {
  const response = await axiosInstance.get("/api/oauth/connections");
  return response.data;
}

export async function disconnectAssistant(id: string): Promise<void> {
  await axiosInstance.delete(`/api/oauth/connections/${id}`);
}

/** The error detail of a failed request, e.g. which regular expression is invalid. */
export function getErrorDetail(error: unknown): string | undefined {
  if (!axios.isAxiosError(error)) return undefined;
  let data = error.response?.data;
  if (typeof data === "string") {
    try {
      data = JSON.parse(data);
    } catch {
      return undefined;
    }
  }
  return (data as { error?: { detail?: string } } | undefined)?.error?.detail;
}

export function isAppErrorCode(error: unknown, code: ErrorCode): boolean {
  if (axios.isAxiosError(error)) {
    const response = error.response?.data as { error: { code: ErrorCode } };
    return response != null && response?.error?.code === code;
  }
  return false;
}
