import { z } from "zod";

import { Payload, queryBoolean } from "@/schemas/common";

export const logsQuery = z.strictObject({
  grep: z.string().optional(),
  exclude: z.string().optional(),
  ignoreCase: queryBoolean.optional(),
  context: z.coerce.number().int().min(0).optional(),
  tail: z.coerce.number().int().min(0).optional(),
  download: queryBoolean.optional(),
});
export type LogsQuery = Payload<typeof logsQuery>;
