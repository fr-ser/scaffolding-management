import { inspect } from "node:util";

export const LOG_LEVELS = ["INFO", "WARN", "ERROR"] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];

/** Pads the level so that the messages of all levels start in the same column. */
export function formatLogLevel(level: LogLevel): string {
  return level.padEnd(5);
}

/** The timestamp and level at the start of every log line, e.g. `2026-01-01T10:00:00.000Z ERROR `. */
const LOG_LINE_PREFIX = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z (INFO |WARN |ERROR) /;

/** The level of a log line, or `undefined` for a line that was not written by this logger. */
export function getLogLevel(line: string): LogLevel | undefined {
  return LOG_LINE_PREFIX.exec(line)?.[1].trimEnd() as LogLevel | undefined;
}

/** Stack trace, cause and properties (e.g. the status of a Dropbox error). */
function formatError(error: unknown): string {
  return inspect(error, { depth: 4 });
}

/**
 * Prefixes every line, including the lines of a stack trace, with the timestamp and level,
 * so that filtering for a level keeps the whole entry.
 */
function writeLog(level: LogLevel, message: string, error?: unknown) {
  const text = error === undefined ? message : `${message}\n${formatError(error)}`;
  const prefix = `${new Date().toISOString()} ${formatLogLevel(level)} `;
  const lines = text.split(/\r?\n/).map((line) => prefix + line);
  console.log(lines.join("\n"));
}

export function logInfo(message: string) {
  writeLog("INFO", message);
}

export function logWarn(message: string, error?: unknown) {
  writeLog("WARN", message, error);
}

export function logError(message: string, error?: unknown) {
  writeLog("ERROR", message, error);
}

/**
 * Logs a crash as an error before the process exits, which Node otherwise
 * writes without timestamp and level.
 * Unhandled promise rejections end up here too, as Node turns them into uncaught exceptions.
 */
export function logUncaughtExceptions() {
  process.on("uncaughtException", (error, origin) => {
    logError(
      origin === "unhandledRejection" ? "Unhandled promise rejection" : "Uncaught exception",
      error,
    );
    process.exit(1);
  });
}
