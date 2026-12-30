import type { DocumentKind } from "@/global/types/appTypes";

/** Leads back to a list with the search the user left it with, if they came from there. */
export function getReturnPath(listPath: string): string {
  // the previous page, which the router keeps in the state of the history
  const previousPath: unknown = window.history.state?.back;
  return typeof previousPath === "string" && previousPath.split("?")[0] === listPath
    ? previousPath
    : listPath;
}

export function getClientListPath() {
  return "/clients";
}

export function getClientEditPath(clientId: string) {
  return `/clients/${clientId}/edit`;
}

export function getClientCreatePath() {
  return "/clients-create";
}

export function getReportingPath() {
  return "/overview";
}

export function getDocumentListPath() {
  return "/documents";
}

export function getDocumentViewPath(kind: DocumentKind, documentId: string) {
  return `/documents/${kind}/${documentId}`;
}

export function getArticleListPath() {
  return "/articles";
}

export function getOrderListPath() {
  return "/orders";
}

export function getOrderCreatePath() {
  return "/orders-create";
}

/** The `subOrderId` of a sub-order that is not created yet, so that a reload opens its form again. */
export const NEW_SUB_ORDER_ID = "new";

export function getOrderEditPath(
  orderId: string,
  kind?: DocumentKind,
  subOrderId?: number | typeof NEW_SUB_ORDER_ID,
) {
  let path = `/orders/${orderId}/edit`;
  if (kind) {
    path += `?kind=${kind}`;
    if (subOrderId) {
      path += `&subOrderId=${subOrderId}`;
    }
  }
  return path;
}

/** Where AI assistants send the user to allow the access, see `authorization_endpoint` in the backend. */
export function getAssistantAccessPath() {
  return "/oauth/authorize";
}

/** Developer page for the system administrator, see the debug item of the NavigationBar. */
export function getDebugPath() {
  return "/debug";
}
