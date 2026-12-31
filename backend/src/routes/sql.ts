import express from "express";

import { checkPermissionMiddleware } from "@/authorization";
import { getAppDataSource } from "@/db";
import { UserPermissions } from "@/global/types/backendTypes";
import { runReadOnlyQuery } from "@/helpers/sqlQuery";
import { validateRequest } from "@/helpers/validateRequest";
import { SqlQueryPayload, sqlQueryPayload } from "@/schemas/sql";

export const sqlRouter = express.Router();

/** Runs a read-only SQL query, so developers can inspect the data without SSH. */
// listed in DIAGNOSTICS_ENDPOINTS for the diagnostics user, so it must not change data
sqlRouter.post(
  "",
  [
    checkPermissionMiddleware(UserPermissions.DATABASE_QUERY),
    validateRequest({ body: sqlQueryPayload }),
  ],
  (req: express.Request<object, unknown, SqlQueryPayload>, res: express.Response) => {
    // the file of the app's own connection, which tests point to a temporary database
    const databasePath = getAppDataSource().options.database as string;
    res.setHeader("Cache-Control", "no-store");
    res.json(runReadOnlyQuery(databasePath, req.body.sql));
  },
);
