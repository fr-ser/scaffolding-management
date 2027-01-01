import express from "express";

import { checkPermissionMiddleware } from "@/authorization";
import { UserPermissions } from "@/global/types/backendTypes";
import { LogFilePaths, readLogs } from "@/helpers/readLogs";
import { validateRequest } from "@/helpers/validateRequest";
import { LogsQuery, logsQuery } from "@/schemas/logs";

/**
 * Serves the application log and the cron log combined (or only one of them with `source`) as plain text,
 * so developers can read them without SSH.
 */
export function getLogsRouter(logFilePaths: LogFilePaths) {
  const logsRouter = express.Router();

  logsRouter.get(
    "",
    [checkPermissionMiddleware(UserPermissions.LOGS_VIEW), validateRequest({ query: logsQuery })],
    async (req: express.Request<object, unknown, unknown, LogsQuery>, res: express.Response) => {
      const { download, ...options } = req.query;
      const text = await readLogs(logFilePaths, options);

      res.setHeader("Content-Type", "text/plain; charset=utf-8");
      res.setHeader("Cache-Control", "no-store");
      if (download) {
        const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
        res.setHeader(
          "Content-Disposition",
          `attachment; filename="scaffolding-${options.source ?? "app-cron"}-${timestamp}.log"`,
        );
      }
      res.send(text);
    },
  );

  return logsRouter;
}
