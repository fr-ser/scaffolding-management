import express from "express";
import basicAuth from "express-basic-auth";

import {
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
  UserPermissions.ATTACHMENTS_VIEW,
  UserPermissions.CLIENTS_EDIT,
  UserPermissions.CLIENTS_VIEW,
  UserPermissions.DOCUMENTS_EDIT,
  UserPermissions.DOCUMENTS_SEND_EMAIL,
  UserPermissions.DOCUMENTS_VIEW,
  UserPermissions.ORDERS_CREATE_DELETE,
  UserPermissions.ORDERS_UPDATE,
  UserPermissions.ORDERS_VIEW,
  UserPermissions.SUB_ORDERS_EDIT,
  UserPermissions.SUB_ORDERS_VIEW,
];

interface User {
  password: string;
  permissions: UserPermissions[];
}

/**
 * The roles are documented in the README; keep it in step.
 * Only the system administrator may use the debug tools (`DATABASE_QUERY`, `DEBUG_PAGE_VIEW`, `LOGS_VIEW`), on the debug page and over MCP.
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
      UserPermissions.ATTACHMENTS_VIEW,
      UserPermissions.CLIENTS_VIEW,
      UserPermissions.DOCUMENTS_EDIT,
      UserPermissions.DOCUMENTS_SEND_EMAIL,
      UserPermissions.DOCUMENTS_VIEW,
      UserPermissions.ORDERS_UPDATE,
      UserPermissions.ORDERS_VIEW,
      UserPermissions.SUB_ORDERS_EDIT,
      UserPermissions.SUB_ORDERS_VIEW,
    ],
  },
  [USER_EMPLOYEE_NAME]: {
    password: USER_EMPLOYEE_PASSWORD,
    permissions: [
      UserPermissions.ATTACHMENTS_VIEW,
      UserPermissions.CLIENTS_VIEW,
      UserPermissions.ORDERS_VIEW,
    ],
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
