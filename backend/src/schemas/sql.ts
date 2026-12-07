import { z } from "zod";

import { Payload, text } from "@/schemas/common";

export const sqlQueryPayload = z.strictObject({ sql: text });
export type SqlQueryPayload = Payload<typeof sqlQueryPayload>;
