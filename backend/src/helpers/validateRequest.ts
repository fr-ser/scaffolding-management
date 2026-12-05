import express from "express";
import { z } from "zod";

import { ErrorCode } from "@/global/types/backendTypes";
import { ApiError } from "@/helpers/apiErrors";

interface RequestSchemas {
  params?: z.ZodType;
  query?: z.ZodType;
  body?: z.ZodType;
}

/**
 * A schema can make its failures report a specific error code instead of INVALID_PAYLOAD,
 * e.g. `z.custom(check, { params: { errorCode: ErrorCode.INVALID_DATE } })`.
 */
function getErrorCode(issue: z.core.$ZodIssue): ErrorCode {
  if (issue.code === "custom" && issue.params?.errorCode) return issue.params.errorCode;
  return ErrorCode.INVALID_PAYLOAD;
}

/**
 * Parses the route parameters, query and body with the given schemas.
 * On success the parsed values replace the raw ones, so handlers see converted types
 * (e.g. numbers in the query) and no unknown fields; otherwise the request fails with a 400.
 */
function toApiError(error: z.ZodError, part: string): ApiError {
  const issue = error.issues[0];
  const path = [part, ...issue.path.map(String)].join(".");
  return new ApiError(getErrorCode(issue), 400, `${path}: ${issue.message}`);
}

export function validateRequest(schemas: RequestSchemas): express.RequestHandler {
  return function validateRequestMiddleware(req, _, next) {
    for (const part of ["params", "query", "body"] as const) {
      const schema = schemas[part];
      if (schema === undefined) continue;

      // Express leaves the body undefined for requests without one.
      const result = schema.safeParse(req[part] ?? {});
      if (!result.success) {
        next(toApiError(result.error, part));
        return;
      }

      // Express 5 defines req.query as a getter, so the parsed value has to shadow it.
      Object.defineProperty(req, part, {
        value: result.data,
        writable: true,
        enumerable: true,
        configurable: true,
      });
    }
    next();
  };
}

/**
 * Validates a single route parameter, e.g. `router.param("id", validateParam(numericId))`.
 * Express runs it for every route of the router that has this parameter.
 */
export function validateParam(schema: z.ZodType): express.RequestParamHandler {
  return function validateParamMiddleware(_, __, next, value, name) {
    const result = schema.safeParse(value);
    next(result.success ? undefined : toApiError(result.error, `params.${name}`));
  };
}

/** Parses a value outside of `validateRequest`, e.g. a field of a multipart form. */
export function parsePayload<Schema extends z.ZodType>(
  schema: Schema,
  value: unknown,
  path: string,
): { data: z.output<Schema>; error?: undefined } | { data?: undefined; error: ApiError } {
  const result = schema.safeParse(value);
  return result.success ? { data: result.data } : { error: toApiError(result.error, path) };
}
