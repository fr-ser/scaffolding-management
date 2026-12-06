import { z } from "zod";

import { ErrorCode } from "@/global/types/backendTypes";
import { isIsoDate } from "@/helpers/validateDates";

/**
 * The payload type a handler works with.
 * Payloads use null to clear a nullable column, but the entity classes leave null out of their
 * column types, so the null is dropped here at the type level to let payloads reach TypeORM.
 */
export type Payload<Schema extends z.ZodType> = WithoutNull<z.output<Schema>>;
type WithoutNull<T> = T extends (infer Item)[]
  ? WithoutNull<Item>[]
  : T extends object
    ? { [Key in keyof T]: WithoutNull<T[Key]> }
    : Exclude<T, null>;

/** A business date ("YYYY-MM-DD"); failures report INVALID_DATE. */
export const isoDate = z.custom<string>(isIsoDate, {
  message: "must be a valid date in the format YYYY-MM-DD",
  params: { errorCode: ErrorCode.INVALID_DATE },
});

/**
 * Every string in a request body: stored strings are never blank, a missing value is null.
 * Body schemas use this instead of `z.string()`, which a test enforces.
 */
export const text = z.string().refine((value) => value.trim() !== "", {
  message: "must not be blank",
  params: { errorCode: ErrorCode.BLANK_STRING },
});

/** An optional text field: null clears it. */
export const optionalText = text.nullable().optional();

/**
 * Fields the database manages.
 * The frontend sends entities back as it received them, so these are accepted but dropped.
 */
export const serverManagedFields = {
  id: z.union([text, z.number()]).optional(),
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
export type ListQuery = Payload<typeof listQuery>;

/** Query values are strings: only "true" and "false" are booleans. */
export const queryBoolean = z.enum(["true", "false"]).transform((value) => value === "true");

/** Route parameter of entities with a generated numeric ID (offers, invoices, ...). */
export const numericId = z.string().regex(/^[1-9]\d*$/, "must be a positive integer");
