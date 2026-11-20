import { ErrorCode } from "@/global/types/backendTypes";
import { ApiError } from "@/helpers/apiErrors";

export function validateDate(value: unknown, field: string, options?: { dateOnly?: boolean }) {
  if (typeof value !== "string")
    throw new ApiError(ErrorCode.INVALID_DATE, 400, `${field} is invalid.`);

  const isDate = /^\d{4}-\d{2}-\d{2}$/.test(value);
  const isTimestamp = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value);
  if (!isDate && (options?.dateOnly || !isTimestamp))
    throw new ApiError(ErrorCode.INVALID_DATE, 400, `${field} is invalid.`);

  const date = new Date(isDate ? `${value}T00:00:00Z` : value);
  if (
    Number.isNaN(date.getTime()) ||
    date.toISOString().slice(0, isDate ? 10 : 19) !== value.slice(0, isDate ? 10 : 19)
  ) {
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
    if (isCreate || Object.prototype.hasOwnProperty.call(payload, field)) {
      validateDate(payload[field], label);
    }
  }
}
