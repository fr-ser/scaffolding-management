import { readFile } from "node:fs/promises";

import express from "express";

import { checkPermissionMiddleware } from "@/authorization";
import { UserPermissions } from "@/global/types/backendTypes";
import { combineLogs } from "@/helpers/combineLogs";
import { filterLog } from "@/helpers/logFilter";
import { validateRequest } from "@/helpers/validateRequest";
import { LogSource, LogsQuery, logsQuery } from "@/schemas/logs";

async function readFileIfExists(filePath: string): Promise<string> {
  try {
    return await readFile(filePath, "utf-8");
  } catch (error) {
    // nothing has been logged or rotated yet
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return "";
    throw error;
  }
}

/** The log including its previous part, which logrotate moves to `<log>.1` (see `deployment/logrotate.conf`). */
async function readLogFile(logFilePath: string): Promise<string> {
  return (await readFileIfExists(`${logFilePath}.1`)) + (await readFileIfExists(logFilePath));
}

/**
 * Serves the application log and the cron log combined (or only one of them with `source`) as plain text,
 * so developers can read them without SSH.
 */
export function getLogsRouter(logFilePaths: Record<LogSource, string>) {
  const logsRouter = express.Router();

  logsRouter.get(
    "",
    [checkPermissionMiddleware(UserPermissions.LOGS_VIEW), validateRequest({ query: logsQuery })],
    async (req: express.Request<object, unknown, unknown, LogsQuery>, res: express.Response) => {
      const { download, source, ...filter } = req.query;
      const log =
        source === undefined
          ? combineLogs(await readLogFile(logFilePaths.app), await readLogFile(logFilePaths.cron))
          : await readLogFile(logFilePaths[source]);
      const text = filterLog(log, filter);

      res.setHeader("Content-Type", "text/plain; charset=utf-8");
      res.setHeader("Cache-Control", "no-store");
      if (download) {
        const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
        res.setHeader(
          "Content-Disposition",
          `attachment; filename="scaffolding-${source ?? "app-cron"}-${timestamp}.log"`,
        );
      }
      res.send(text);
    },
  );

  return logsRouter;
}
