import { z } from "zod";

import { ErrorCode } from "@/global/types/backendTypes";
import { isIsoDate } from "@/helpers/validateDates";

/** A business date ("YYYY-MM-DD"); failures report INVALID_DATE. */
export const isoDate = z.custom<string>(isIsoDate, {
  message: "must be a valid date in the format YYYY-MM-DD",
  params: { errorCode: ErrorCode.INVALID_DATE },
});

/** An optional text field: null clears it, and blank strings are rejected by `rejectBlankStrings`. */
export const optionalText = z.string().nullable().optional();

/**
 * Fields the database manages.
 * The frontend sends entities back as it received them, so these are accepted but dropped.
 */
export const serverManagedFields = {
  id: z.string().optional(),
  created_at: z.number().optional(),
  updated_at: z.number().optional(),
};

export function omitServerManagedFields<T extends { id?: unknown }>(
  payload: T & { created_at?: unknown; updated_at?: unknown },
) {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { id, created_at, updated_at, ...rest } = payload;
  return rest;
}

export const listQuery = z.strictObject({
  skip: z.coerce.number().int().min(0).default(0),
  take: z.coerce.number().int().min(1).default(100),
  search: z.string().optional(),
});
export type ListQuery = z.infer<typeof listQuery>;
