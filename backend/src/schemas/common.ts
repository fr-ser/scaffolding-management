import { z } from "zod";

import { ArticleKind } from "@/global/types/appTypes";
import { ErrorCode } from "@/global/types/backendTypes";
import { isItemUnit } from "@/global/units";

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

/**
 * Business dates are calendar dates without a time or timezone, stored as "YYYY-MM-DD".
 */
export function isIsoDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;

  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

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

/** Far longer than any name or title; SQLite fails with an error for very long patterns. */
export const MAX_SEARCH_LENGTH = 200;

export const listQuery = z.strictObject({
  skip: z.coerce.number().int().min(0).default(0),
  take: z.coerce.number().int().min(1).default(100),
  search: z.string().trim().max(MAX_SEARCH_LENGTH).optional(),
});
export type ListQuery = Payload<typeof listQuery>;

/** Query values are strings: only "true" and "false" are booleans. */
export const queryBoolean = z.enum(["true", "false"]).transform((value) => value === "true");

/** Route parameter of entities with a generated numeric ID (offers, invoices, ...). */
export const numericId = z.string().regex(/^[1-9]\d*$/, "must be a positive integer");

interface ItemUnitFields {
  kind?: ArticleKind;
  unit?: string | null;
  price?: number | null;
}

/**
 * A billable item needs a unit from the fixed list; a heading has neither unit nor price.
 * Returns what is wrong with the item, if anything.
 */
export function getItemUnitProblem(item: ItemUnitFields) {
  if (item.kind === ArticleKind.heading) {
    if (item.unit != null || item.price != null) {
      return { path: [], message: "a heading has no unit or price" };
    }
    return undefined;
  }
  if (item.unit == null || !isItemUnit(item.unit)) {
    return { path: ["unit"], message: "the unit is missing or unknown" };
  }
  return undefined;
}

/** Refinement for the schemas of articles and line items; failures report INVALID_ITEM. */
export function checkItemUnit(item: ItemUnitFields, context: z.RefinementCtx) {
  const problem = getItemUnitProblem(item);
  if (problem === undefined) return;
  context.addIssue({
    code: "custom",
    path: problem.path,
    message: problem.message,
    params: { errorCode: ErrorCode.INVALID_ITEM },
  });
}
