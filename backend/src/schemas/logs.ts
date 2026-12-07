import { z } from "zod";

import { Payload, queryBoolean } from "@/schemas/common";

/** The log files `/api/logs` can serve: the application log and the log of the cron tasks. */
export const LOG_SOURCES = ["app", "cron"] as const;
export type LogSource = (typeof LOG_SOURCES)[number];

export const logsQuery = z.strictObject({
  source: z.enum(LOG_SOURCES).optional(),
  grep: z.string().optional(),
  exclude: z.string().optional(),
  ignoreCase: queryBoolean.optional(),
  context: z.coerce.number().int().min(0).optional(),
  tail: z.coerce.number().int().min(0).optional(),
  download: queryBoolean.optional(),
});
export type LogsQuery = Payload<typeof logsQuery>;
