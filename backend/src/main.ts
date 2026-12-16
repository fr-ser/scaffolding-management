import path from "node:path";

import compression from "compression";
import "dotenv/config";
import express from "express";
import basicAuth from "express-basic-auth";
import "source-map-support/register";

import { USERS, readOnlyGuard } from "@/authorization";
import { CRON_LOG_FILE_PATH, LOG_FILE_PATH, STATIC_FILE_ROOT } from "@/config";
import { ErrorCode } from "@/global/types/backendTypes";
import { ApiError } from "@/helpers/apiErrors";
import {
  BASIC_AUTH_REALM,
  apiErrorHandler,
  crossSiteRequestGuard,
  failedLoginLimiter,
  httpsRedirect,
  logoutChallenge,
  requestLogger,
  timeoutCheck,
} from "@/helpers/middleware";
import { articlesRouter } from "@/routes/articles";
import { clientsRouter } from "@/routes/clients";
import { databaseRouter } from "@/routes/database";
import { documentsRouter } from "@/routes/documents";
import { getLogsRouter } from "@/routes/logs";
import { ordersRouter } from "@/routes/orders";
import { sqlRouter } from "@/routes/sql";
import { usersRouter } from "@/routes/users";

/** 10 rejected logins per IP address within 15 minutes, which leaves room for typos. */
const FAILED_LOGIN_LIMIT = { limit: 10, windowMs: 15 * 60 * 1000 };

export function getApp(options?: {
  requestLogging?: boolean;
  logFilePath?: string;
  cronLogFilePath?: string;
  /** Redirect HTTP requests (except the public endpoints) to HTTPS on this port. */
  httpsRedirectPort?: number | string;
  /** Rejected logins allowed per IP address within the window before it is blocked. */
  failedLoginLimit?: { limit: number; windowMs: number };
}) {
  const app = express();

  app.use(timeoutCheck);
  app.use(compression());

  if (options?.requestLogging) {
    app.use(requestLogger);
  }

  app.get("/api/health", (_, res) => {
    // this is a public endpoint (required for freshping)
    res.status(200).send("OK");
  });

  // this endpoint needs to be public for SSL renewal
  app.get("/.well-known/acme-challenge/:fileName", (req, res) => {
    const filePath = path.resolve(
      path.join(
        STATIC_FILE_ROOT,
        ".well-known",
        "acme-challenge",
        path.basename(req.params.fileName),
      ),
    );

    res.sendFile(filePath, { dotfiles: "allow" }, (err) => {
      if (err) {
        res.status(404).send("Not found");
      }
    });
  });

  // after the public endpoints, which must stay reachable over HTTP (health checks and SSL renewal)
  if (options?.httpsRedirectPort !== undefined) {
    app.use(httpsRedirect(options.httpsRedirectPort));
  }

  app.use(crossSiteRequestGuard);
  // before the failed login limiter, as its rejection is no failed login
  app.use(logoutChallenge);
  app.use(failedLoginLimiter(options?.failedLoginLimit ?? FAILED_LOGIN_LIMIT));
  app.use(
    basicAuth({
      challenge: true,
      realm: BASIC_AUTH_REALM,
      users: Object.entries(USERS).reduce(
        (acc, [name, { password }]) => {
          acc[name] = password;
          return acc;
        },
        {} as Record<string, string>,
      ),
    }),
  );
  // after the basic auth, which sets the user
  app.use(readOnlyGuard);

  app.use(express.json({ limit: "5mb" }));
  app.use(express.text({ type: "text/plain", limit: "1mb" }));
  app.use(express.text({ type: "text/html", limit: "3mb" }));
  app.use(express.static(STATIC_FILE_ROOT));
  app.use("/api/users", usersRouter);
  app.use("/api/clients", clientsRouter);
  app.use("/api/orders", ordersRouter);
  app.use("/api/articles", articlesRouter);
  app.use("/api/documents", documentsRouter);
  app.use(
    "/api/logs",
    getLogsRouter({
      app: options?.logFilePath ?? LOG_FILE_PATH,
      cron: options?.cronLogFilePath ?? CRON_LOG_FILE_PATH,
    }),
  );
  app.use("/api/sql", sqlRouter);
  app.use("/api/database", databaseRouter);
  // unknown API routes must not fall through to the frontend's index.html
  app.use("/api", (_req, _res, next) => next(new ApiError(ErrorCode.ROUTE_NOT_FOUND, 404)));
  app.use(apiErrorHandler);

  // this "catch all" route is required for frontend routing
  app.get("/{*splat}", (_, res) => {
    res.sendFile(path.resolve(path.join(STATIC_FILE_ROOT, "index.html")));
  });

  return app;
}
