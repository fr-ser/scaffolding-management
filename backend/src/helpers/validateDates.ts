import { ErrorCode } from "@/global/types/backendTypes";
import { ApiError } from "@/helpers/apiErrors";

/**
 * Business dates are calendar dates without a time or timezone, stored as "YYYY-MM-DD".
 */
export function validateDate(value: unknown, field: string) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    throw new ApiError(ErrorCode.INVALID_DATE, 400, `${field} is invalid.`);

  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new ApiError(ErrorCode.INVALID_DATE, 400, `${field} is invalid.`);
  }
}

export function validateDateFields<T extends object>(
  payload: T,
  fields: Partial<Record<keyof T, string>>,
  isCreate: boolean,
) {
  for (const field of Object.keys(fields) as (keyof T & string)[]) {
    const label = fields[field];
    if (label === undefined) continue;
    if (isCreate || payload[field] !== undefined) {
      validateDate(payload[field], label);
    }
  }
}
