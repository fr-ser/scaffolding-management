import { readFile } from "node:fs/promises";

import { combineLogs } from "@/helpers/combineLogs";
import { LogFilter, filterLog } from "@/helpers/logFilter";
import { LogSource } from "@/schemas/logs";

export type LogFilePaths = Record<LogSource, string>;

async function readFileIfExists(filePath: string): Promise<string> {
  try {
    return await readFile(filePath, "utf-8");
  } catch (error) {
    // nothing has been logged or rotated yet
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return "";
    throw error;
  }
}

/**
 * The log including its previous parts: logrotate moves the log to `<log>.1`, and the errors of the `<log>.1`
 * that it replaces to `<log>.errors` (see `deployment/logrotate.conf`).
 * Each line is in one file only, and the files follow each other in time.
 */
async function readLogFile(logFilePath: string): Promise<string> {
  return (
    (await readFileIfExists(`${logFilePath}.errors`)) +
    (await readFileIfExists(`${logFilePath}.1`)) +
    (await readFileIfExists(logFilePath))
  );
}

/** The filtered lines of the application log and the cron log combined, or of only one of them with `source`. */
export async function readLogs(
  logFilePaths: LogFilePaths,
  { source, ...filter }: LogFilter & { source?: LogSource },
): Promise<string> {
  const log =
    source === undefined
      ? combineLogs(await readLogFile(logFilePaths.app), await readLogFile(logFilePaths.cron))
      : await readLogFile(logFilePaths[source]);
  return filterLog(log, filter);
}
