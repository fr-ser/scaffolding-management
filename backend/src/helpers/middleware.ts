import { setTimeout } from "node:timers";

import express from "express";
import basicAuth from "express-basic-auth";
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

/**
 * The authenticated user, `invalid-credentials` if credentials were sent but rejected, or `-` without credentials.
 * Morgan logs when the response finishes, so the basic auth running after the logger has set `req.auth` by then.
 */
export function getRequestUser(req: express.Request): string {
  const user = (req as Partial<basicAuth.IBasicAuthedRequest>).auth?.user;
  if (user !== undefined) return user;
  return req.headers.authorization ? "invalid-credentials" : "-";
}
morgan.token("user", getRequestUser);

export const requestLogger = morgan(
  ":date[iso] :remote-addr :protocol :req[Host] :user :method :url :status :res[content-length] - :response-time[0] ms",
  {
    // eslint-disable-next-line  @typescript-eslint/no-unused-vars
    skip: function shouldLoggerSkip(req: express.Request, _: express.Response): boolean {
      if (req.originalUrl.startsWith("/assets")) return true;
      else if (req.originalUrl.startsWith("/api/health")) return true;
      else return false;
    },
  },
);

/**
 * Redirects plain HTTP requests to HTTPS on the same host, so credentials are never sent unencrypted.
 * Requests by IP address keep working, they are redirected to HTTPS on that IP.
 */
export function httpsRedirect(httpsPort: number | string) {
  const portSuffix = String(httpsPort) === "443" ? "" : `:${httpsPort}`;
  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (req.secure) return next();
    res.redirect(301, `https://${req.hostname}${portSuffix}${req.originalUrl}`);
  };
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
