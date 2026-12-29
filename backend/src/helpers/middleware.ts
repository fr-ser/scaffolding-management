import { setTimeout } from "node:timers";

import express from "express";
import basicAuth from "express-basic-auth";
import morgan from "morgan";

import { ErrorCode } from "@/global/types/backendTypes";
import { ApiError } from "@/helpers/apiErrors";
import { LogLevel, formatLogLevel, logError, logWarn } from "@/helpers/logging";
import { getLoginPage } from "@/helpers/loginPage";

export function timeoutCheck(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction,
) {
  setTimeout(function timeoutTimer() {
    if (!res.headersSent) {
      logWarn(`Possible timeout error: ${req.path}`);
    }
  }, 30000);
  next();
}

morgan.token("protocol", (req: express.Request) => req.protocol);

/** Whether the request carries a user name and password, unlike e.g. the token of an AI assistant. */
function hasBasicCredentials(req: express.Request): boolean {
  return /^basic\b/i.test(req.headers.authorization ?? "");
}

/**
 * The authenticated user, `logged-out` if `logoutChallenge` rejected the request,
 * `invalid-credentials` if a user name and password were sent but rejected, `invalid-token` for any other
 * credentials that were not accepted, or `-` without credentials.
 * fail2ban counts only `invalid-credentials`: the tokens of AI assistants expire every hour, and all users
 * of an assistant share the servers of its provider, so a ban would lock all of them out.
 * For a valid token `res.locals.assistantUser` is the user who connected the assistant.
 * Morgan logs when the response finishes, so the basic auth running after the logger has set `req.auth` by then.
 * The basic auth sets `req.auth` before it checks the password, so a rejected login is told apart by its 401.
 */
export function getRequestUser(req: express.Request, res?: express.Response): string {
  if (res?.locals?.loggedOut) return "logged-out";
  if (res?.locals?.assistantUser) return res.locals.assistantUser;
  if (!req.headers.authorization) return "-";
  if (!hasBasicCredentials(req)) return "invalid-token";
  const user = (req as Partial<basicAuth.IBasicAuthedRequest>).auth?.user;
  if (user === undefined || res?.statusCode === 401) return "invalid-credentials";
  return user;
}
morgan.token<express.Request, express.Response>("user", getRequestUser);

/**
 * Server errors are errors, client errors warnings.
 * The first request of a browser comes without credentials and gets a 401 to ask for them, which is normal,
 * and so is the 401 that makes an AI assistant renew its expired token.
 */
export function getRequestLogLevel(req: express.Request, res: express.Response): LogLevel {
  // the client closed the connection before the response was sent
  if (!res.headersSent) return "WARN";
  if (res.statusCode >= 500) return "ERROR";
  // the rejection that completes a logout, see `logoutChallenge`
  if (res.locals?.loggedOut) return "INFO";
  if (res.statusCode === 401 && !hasBasicCredentials(req)) return "INFO";
  if (res.statusCode >= 400) return "WARN";
  return "INFO";
}
morgan.token("level", (req: express.Request, res: express.Response) =>
  formatLogLevel(getRequestLogLevel(req, res)),
);

/**
 * Starts with the timestamp and level like the lines of `@/helpers/logging`.
 * fail2ban blocks IP addresses after too many lines with `invalid-credentials` and status 401,
 * and after a few lines without credentials (`-`) for paths that only vulnerability scanners request,
 * so a change of this format needs the same change in `deployment/fail2ban/filter.d/scaffolding.conf`
 * and `scaffolding-scanner.conf` there.
 */
export const requestLogger = morgan(
  ":date[iso] :level :remote-addr :protocol :req[Host] :user :method :url :status :res[content-length] - :response-time[0] ms",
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

/**
 * Keeps other websites from showing the app in a frame, where they could trick a logged-in user into clicking
 * something, e.g. allowing the access of an AI assistant.
 */
export function denyFraming(_: express.Request, res: express.Response, next: express.NextFunction) {
  res.setHeader("Content-Security-Policy", "frame-ancestors 'none'");
  next();
}

export const BASIC_AUTH_REALM = "scaffolding";

/** Set by `POST /api/users/logout` for `logoutChallenge`. */
export const LOGGED_OUT_COOKIE = "logged_out";

/** A session cookie, only for this app and invisible to its scripts. */
export function getLoggedOutCookieOptions(req: express.Request): express.CookieOptions {
  return { path: "/", httpOnly: true, sameSite: "strict", secure: req.secure };
}

function hasLoggedOutCookie(req: express.Request): boolean {
  return (req.headers.cookie ?? "")
    .split(";")
    .some((cookie) => cookie.trim() === `${LOGGED_OUT_COOKIE}=1`);
}

/**
 * Completes a logout: Basic Auth has none, the browser sends the stored credentials until it is closed.
 * After `POST /api/users/logout` has set the cookie, the next page load is rejected once with a 401,
 * even with valid credentials, and the cookie is removed.
 * Browsers drop stored credentials that were rejected and ask for new ones, so the user can log in again.
 * API requests pass, as the page that logs out may still send some before it reloads.
 * Its rejection is logged with the user `logged-out`, so fail2ban does not count it as a failed login.
 */
export function logoutChallenge(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction,
) {
  if (/^\/api(\/|$)/.test(req.path) || !hasLoggedOutCookie(req)) return next();

  res.locals.loggedOut = true;
  res.clearCookie(LOGGED_OUT_COOKIE, getLoggedOutCookieOptions(req));
  res
    .status(401)
    .set("WWW-Authenticate", `Basic realm="${BASIC_AUTH_REALM}"`)
    .send(
      getLoginPage("Sie wurden abgemeldet. Laden Sie die Seite neu, um sich wieder anzumelden."),
    );
}

const SAFE_METHODS = ["GET", "HEAD", "OPTIONS"];

/**
 * Rejects requests that change data and were started by another website.
 * Browsers attach cached Basic Auth credentials even to cross-site form submissions
 * (e.g. a multipart POST to send an e-mail), so without this check another site
 * could act in the name of a logged-in user.
 * Requests without these headers come from non-browser clients and pass.
 */
export function crossSiteRequestGuard(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction,
) {
  if (SAFE_METHODS.includes(req.method)) return next();

  const fetchSite = req.headers["sec-fetch-site"];
  const origin = req.headers.origin;
  let isSameOrigin: boolean;
  if (fetchSite !== undefined) {
    // "none" is a request the user started directly, e.g. from the address bar
    isSameOrigin = fetchSite === "same-origin" || fetchSite === "none";
  } else if (origin !== undefined) {
    isSameOrigin = URL.canParse(origin) && new URL(origin).host === req.headers.host;
  } else {
    isSameOrigin = true;
  }

  if (isSameOrigin) return next();
  logWarn(
    `Blocked cross-site ${req.method} request to ${req.originalUrl} from ${origin ?? fetchSite}`,
  );
  res.status(403).send("Forbidden");
}

/** Errors of the body parsers (e.g. invalid JSON, a too large body) carry their HTTP status. */
function getClientErrorStatus(err: unknown): number | undefined {
  const status = (err as { status?: unknown } | null)?.status;
  return typeof status === "number" && status >= 400 && status < 500 ? status : undefined;
}

export function apiErrorHandler(
  err: unknown,
  req: express.Request,
  res: express.Response,
  _: express.NextFunction, // eslint-disable-line @typescript-eslint/no-unused-vars
) {
  if (err instanceof ApiError) {
    const status = err.errorStatus;
    const message = `${err.errorCode} - ${err}`;
    if (status >= 500) logError(message);
    else logWarn(message);
    res.status(status).send({
      error: {
        code: err.errorCode,
        ...(err.detail !== undefined && { detail: err.detail }),
      },
    });
  } else if (getClientErrorStatus(err) !== undefined) {
    const status = getClientErrorStatus(err)!;
    const code = status === 413 ? ErrorCode.PAYLOAD_TOO_LARGE : ErrorCode.INVALID_PAYLOAD;
    logWarn(`${code} - ${err}`);
    res.status(status).send({ error: { code, detail: (err as Error).message } });
  } else {
    logError(`Unexpected error in ${req.method} ${req.originalUrl}`, err);
    res.status(500).send({ error: { code: ErrorCode.INTERNAL } });
  }
}
