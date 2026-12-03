import { setTimeout } from "node:timers";

import express from "express";
import morgan from "morgan";

import { ErrorCode } from "@/global/types/backendTypes";
import { ApiError } from "@/helpers/apiErrors";
import { log } from "@/helpers/logging";

export function timeoutCheck(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction,
) {
  setTimeout(function timeoutTimer() {
    if (!res.headersSent) {
      log(`Possible timeout error: ${req.path} `);
    }
  }, 30000);
  next();
}

morgan.token("protocol", (req: express.Request) => req.protocol);

export const requestLogger = morgan(
  ":date[iso] :remote-addr :protocol :req[Host] :method :url :status :res[content-length] - :response-time[0] ms",
  {
    // eslint-disable-next-line  @typescript-eslint/no-unused-vars
    skip: function shouldLoggerSkip(req: express.Request, _: express.Response): boolean {
      if (req.originalUrl.startsWith("/assets")) return true;
      else if (req.originalUrl.startsWith("/api/health")) return true;
      else return false;
    },
  },
);

function findBlankStringPath(value: unknown, path: string): string | undefined {
  if (typeof value === "string") return value.trim() ? undefined : path;
  if (value === null || typeof value !== "object") return undefined;
  for (const [key, child] of Object.entries(value)) {
    const blankPath = findBlankStringPath(child, path ? `${path}.${key}` : key);
    if (blankPath !== undefined) return blankPath;
  }
  return undefined;
}

/**
 * Rejects JSON bodies containing empty or whitespace-only strings.
 * Missing values must be sent as null so that stored strings are never blank.
 */
export function rejectBlankStrings(
  req: express.Request,
  _: express.Response,
  next: express.NextFunction,
) {
  const blankPath = findBlankStringPath(req.body, "");
  if (blankPath !== undefined) {
    next(new ApiError(ErrorCode.BLANK_STRING, 400, `Field "${blankPath}" must not be blank.`));
    return;
  }
  next();
}

export function apiErrorHandler(
  err: unknown,
  _: express.Request,
  res: express.Response,
  _2: express.NextFunction, // eslint-disable-line @typescript-eslint/no-unused-vars
) {
  if (err instanceof ApiError) {
    const status = err.errorStatus;
    log(`Error: ${err.errorCode} - ${err}`);
    res.status(status).send({
      error: {
        code: err.errorCode,
        ...(err.detail !== undefined && { detail: err.detail }),
      },
    });
  } else {
    log(`Error: Unknown - ${err}`);
    res.status(500).send({ error: { code: ErrorCode.INTERNAL } });
  }
}
