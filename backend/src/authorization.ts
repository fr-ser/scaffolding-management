import express from "express";
import basicAuth from "express-basic-auth";

import {
  DIAGNOSTICS_USER,
  SYSADMIN_USER,
  USER_ADMIN_NAME,
  USER_ADMIN_PASSWORD,
  USER_EMPLOYEE_NAME,
  USER_EMPLOYEE_PASSWORD,
  USER_INVOICING_NAME,
  USER_INVOICING_PASSWORD,
  USER_PARTNER_NAME,
  USER_PARTNER_PASSWORD,
} from "@/config";
import { UserPermissions } from "@/global/types/backendTypes";

/** All business permissions, without the debug tools (logs, SQL and the debug page). */
const adminPermissions = [
  UserPermissions.ARTICLES_EDIT,
  UserPermissions.ARTICLES_VIEW,
  UserPermissions.ASSISTANTS_CONNECT,
  UserPermissions.ATTACHMENTS_EDIT,
  UserPermissions.CLIENTS_EDIT,
  UserPermissions.DOCUMENTS_EDIT,
  UserPermissions.DOCUMENTS_SEND_EMAIL,
  UserPermissions.DOCUMENTS_VIEW,
  UserPermissions.ORDERS_CREATE_DELETE,
  UserPermissions.ORDERS_UPDATE,
  UserPermissions.SUB_ORDERS_EDIT,
  UserPermissions.SUB_ORDERS_VIEW,
];

interface User {
  password: string;
  permissions: UserPermissions[];
}

/**
 * The roles are documented in the README; keep it in step.
 * Only the system administrator and the diagnostics user may use the debug endpoints
 * (`LOGS_VIEW`, `DATABASE_QUERY`), and only the system administrator sees the debug page.
 */
export const USERS: Record<string, User> = {
  [USER_ADMIN_NAME]: {
    password: USER_ADMIN_PASSWORD,
    permissions: adminPermissions,
  },
  [USER_PARTNER_NAME]: {
    password: USER_PARTNER_PASSWORD,
    permissions: adminPermissions,
  },
  [USER_INVOICING_NAME]: {
    password: USER_INVOICING_PASSWORD,
    permissions: [
      UserPermissions.ASSISTANTS_CONNECT,
      UserPermissions.DOCUMENTS_EDIT,
      UserPermissions.DOCUMENTS_SEND_EMAIL,
      UserPermissions.DOCUMENTS_VIEW,
      UserPermissions.ORDERS_UPDATE,
      UserPermissions.SUB_ORDERS_EDIT,
      UserPermissions.SUB_ORDERS_VIEW,
    ],
  },
  [USER_EMPLOYEE_NAME]: {
    password: USER_EMPLOYEE_PASSWORD,
    permissions: [],
  },
  ...(SYSADMIN_USER && {
    [SYSADMIN_USER.name]: {
      password: SYSADMIN_USER.password,
      permissions: [
        ...adminPermissions,
        UserPermissions.ASSISTANTS_MANAGE,
        UserPermissions.DATABASE_QUERY,
        UserPermissions.DEBUG_PAGE_VIEW,
        UserPermissions.LOGS_VIEW,
      ],
    },
  }),
  // the diagnostics user: for investigating problems through the API; limited further by `diagnosticsGuard`
  ...(DIAGNOSTICS_USER && {
    [DIAGNOSTICS_USER.name]: {
      password: DIAGNOSTICS_USER.password,
      permissions: [
        UserPermissions.DATABASE_QUERY,
        UserPermissions.DOCUMENTS_VIEW, // for the PDF files
        UserPermissions.LOGS_VIEW,
      ],
    },
  }),
};

export function getPermissionsForUser(user: string) {
  return USERS?.[user]?.permissions || [];
}

export function checkPermissionMiddleware(requiredPermission: UserPermissions) {
  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const request = req as basicAuth.IBasicAuthedRequest;
    const userPermissions = getPermissionsForUser(request.auth.user);

    if (!userPermissions.includes(requiredPermission)) {
      res.status(403).send("Forbidden");
    } else next();
  };
}

/**
 * All endpoints that the diagnostics user may use; the guard rejects everything else, including the web interface.
 * Business data that AI assistants can read over MCP does not belong here (see ADR-012 in docs/decisions.md),
 * and neither does an endpoint that changes data, sends emails or uploads files.
 * A GET endpoint also allows HEAD. The handler still checks its permission.
 */
const DIAGNOSTICS_ENDPOINTS = [
  { method: "GET", path: /^\/api\/users$/ },
  { method: "GET", path: /^\/api\/logs$/ },
  { method: "GET", path: /^\/api\/fail2ban\/status$/ },
  { method: "GET", path: /^\/api\/database\/(overview|last-page-loads)$/ },
  { method: "POST", path: /^\/api\/sql$/ },
  // the files, which MCP does not offer
  { method: "GET", path: /^\/api\/orders\/[^/]+\/attachments$/ },
  { method: "POST", path: /^\/api\/documents\/pdf-download$/ },
];

function isDiagnosticsEndpoint(req: express.Request) {
  const method = req.method === "HEAD" ? "GET" : req.method;
  // Express routing ignores a trailing slash
  const path = req.path.replace(/(?<=.)\/$/, "");
  return DIAGNOSTICS_ENDPOINTS.some(
    (endpoint) => endpoint.method === method && endpoint.path.test(path),
  );
}

/**
 * Allows the diagnostics user only the `DIAGNOSTICS_ENDPOINTS`.
 * It runs after the basic auth, which sets the user; requests without a user pass through.
 */
export function diagnosticsGuard(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction,
) {
  const user = (req as Partial<basicAuth.IBasicAuthedRequest>).auth?.user;
  if (user !== undefined && user === DIAGNOSTICS_USER?.name && !isDiagnosticsEndpoint(req)) {
    res.status(403).send("Forbidden");
  } else next();
}
