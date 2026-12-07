import { readFile } from "node:fs/promises";

import express from "express";

import { checkPermissionMiddleware } from "@/authorization";
import { UserPermissions } from "@/global/types/backendTypes";
import { filterLog } from "@/helpers/logFilter";
import { validateRequest } from "@/helpers/validateRequest";
import { LogSource, LogsQuery, logsQuery } from "@/schemas/logs";

async function readLogFile(logFilePath: string): Promise<string> {
  try {
    return await readFile(logFilePath, "utf-8");
  } catch (error) {
    // nothing has been logged yet
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return "";
    throw error;
  }
}

/**
 * Serves the application log or the cron log (`source=cron`) as plain text,
 * so developers can read them without SSH.
 */
export function getLogsRouter(logFilePaths: Record<LogSource, string>) {
  const logsRouter = express.Router();

  logsRouter.get(
    "",
    [checkPermissionMiddleware(UserPermissions.LOGS_VIEW), validateRequest({ query: logsQuery })],
    async (req: express.Request<object, unknown, unknown, LogsQuery>, res: express.Response) => {
      const { download, source = "app", ...filter } = req.query;
      const text = filterLog(await readLogFile(logFilePaths[source]), filter);

      res.setHeader("Content-Type", "text/plain; charset=utf-8");
      res.setHeader("Cache-Control", "no-store");
      if (download) {
        const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
        res.setHeader(
          "Content-Disposition",
          `attachment; filename="scaffolding-${source}-${timestamp}.log"`,
        );
      }
      res.send(text);
    },
  );

  return logsRouter;
}
