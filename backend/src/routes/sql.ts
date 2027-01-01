import express from "express";

import { checkPermissionMiddleware } from "@/authorization";
import { UserPermissions } from "@/global/types/backendTypes";
import { queryAppDatabase } from "@/helpers/sqlQuery";
import { validateRequest } from "@/helpers/validateRequest";
import { SqlQueryPayload, sqlQueryPayload } from "@/schemas/sql";

export const sqlRouter = express.Router();

/** Runs a read-only SQL query for the debug page; AI assistants use the MCP tool `query_database`. */
sqlRouter.post(
  "",
  [
    checkPermissionMiddleware(UserPermissions.DATABASE_QUERY),
    validateRequest({ body: sqlQueryPayload }),
  ],
  (req: express.Request<object, unknown, SqlQueryPayload>, res: express.Response) => {
    res.setHeader("Cache-Control", "no-store");
    res.json(queryAppDatabase(req.body.sql));
  },
);
