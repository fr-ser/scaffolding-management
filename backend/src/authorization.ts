import express from "express";
import basicAuth from "express-basic-auth";

import {
  READONLY_USER,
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
  /** The user may only use GET and HEAD, like the diagnostics login; see `readOnlyGuard`. */
  readOnly?: boolean;
}

/**
 * The roles are documented in the README; keep it in step.
 * Only the system administrator and the diagnostics login may use the debug endpoints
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
  // the diagnostics login: for investigating problems through the API, without the debug page
  ...(READONLY_USER && {
    [READONLY_USER.name]: {
      password: READONLY_USER.password,
      permissions: [
        UserPermissions.ARTICLES_VIEW,
        UserPermissions.DATABASE_QUERY,
        UserPermissions.DOCUMENTS_VIEW,
        UserPermissions.LOGS_VIEW,
        UserPermissions.SUB_ORDERS_VIEW,
      ],
      readOnly: true,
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

const READ_ONLY_METHODS = ["GET", "HEAD"];

/**
 * Endpoints with another method than GET that only read data, so the diagnostics login may use them.
 * Express has no handler metadata, so this list is the counterpart of an `@AllowReadOnly()` decorator.
 * Each entry is the full path, and its handler carries a comment pointing here.
 */
export const READ_ONLY_ALLOWED_ENDPOINTS = [
  { method: "POST", path: "/api/documents/pdf-download" },
  { method: "POST", path: "/api/sql" },
];

function isReadOnlyAllowed(req: express.Request) {
  if (READ_ONLY_METHODS.includes(req.method)) return true;
  // Express routing ignores a trailing slash
  const path = req.path.replace(/(?<=.)\/$/, "");
  return READ_ONLY_ALLOWED_ENDPOINTS.some(
    (endpoint) => endpoint.method === req.method && endpoint.path === path,
  );
}

/**
 * Allows the diagnostics login only GET and HEAD requests and the `READ_ONLY_ALLOWED_ENDPOINTS`.
 * It runs after the basic auth, which sets the user; requests without a user pass through.
 */
export function readOnlyGuard(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction,
) {
  const user = (req as Partial<basicAuth.IBasicAuthedRequest>).auth?.user;
  if (user !== undefined && USERS[user]?.readOnly && !isReadOnlyAllowed(req)) {
    res.status(403).send("Forbidden");
  } else next();
}
