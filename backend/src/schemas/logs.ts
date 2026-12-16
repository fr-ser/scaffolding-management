import { z } from "zod";

import { LogLevel } from "@/helpers/logging";
import { Payload, queryBoolean } from "@/schemas/common";

/** The log files `/api/logs` can serve on their own: the application log and the log of the cron tasks. */
export const LOG_SOURCES = ["app", "cron"] as const;
export type LogSource = (typeof LOG_SOURCES)[number];

/** The minimum level of the lines to keep, in lower case for the URL. */
export const LOG_LEVEL_FILTERS = ["warn", "error"] as const;

export const logsQuery = z.strictObject({
  // without a source both logs are combined
  source: z.enum(LOG_SOURCES).optional(),
  level: z
    .enum(LOG_LEVEL_FILTERS)
    .transform((level) => level.toUpperCase() as LogLevel)
    .optional(),
  grep: z.string().optional(),
  exclude: z.string().optional(),
  ignoreCase: queryBoolean.optional(),
  context: z.coerce.number().int().min(0).optional(),
  tail: z.coerce.number().int().min(0).optional(),
  download: queryBoolean.optional(),
});
export type LogsQuery = Payload<typeof logsQuery>;
