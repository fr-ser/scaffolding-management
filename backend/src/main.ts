import path from "node:path";

import compression from "compression";
import express from "express";
import basicAuth from "express-basic-auth";
import "source-map-support/register";

import { OAuthServer } from "@/assistants/oauthServer";
import { USERS } from "@/authorization";
import {
  CRON_LOG_FILE_PATH,
  LOG_FILE_PATH,
  MCP_CONFIG,
  McpConfig,
  STATIC_FILE_ROOT,
} from "@/config";
import { ErrorCode } from "@/global/types/backendTypes";
import { ApiError } from "@/helpers/apiErrors";
import { getUnauthorizedResponse } from "@/helpers/loginPage";
import {
  BASIC_AUTH_REALM,
  apiErrorHandler,
  crossSiteRequestGuard,
  denyFraming,
  httpsRedirect,
  logoutChallenge,
  requestLogger,
  timeoutCheck,
} from "@/helpers/middleware";
import { LogFilePaths } from "@/helpers/readLogs";
import { articlesRouter } from "@/routes/articles";
import { getAssistantsRouter, getOAuthRouter } from "@/routes/assistants";
import { clientsRouter } from "@/routes/clients";
import { databaseRouter } from "@/routes/database";
import { documentsRouter } from "@/routes/documents";
import { fail2banRouter } from "@/routes/fail2ban";
import { getLogsRouter } from "@/routes/logs";
import { ordersRouter } from "@/routes/orders";
import { sqlRouter } from "@/routes/sql";
import { usersRouter } from "@/routes/users";

export function getApp(options?: {
  requestLogging?: boolean;
  logFilePath?: string;
  cronLogFilePath?: string;
  /** Redirect HTTP requests (except the public endpoints) to HTTPS on this port. */
  httpsRedirectPort?: number | string;
  /** The access of AI assistants; null turns it off. */
  mcpConfig?: McpConfig | null;
}) {
  const app = express();
  const mcpConfig = options?.mcpConfig === undefined ? MCP_CONFIG : options.mcpConfig;
  const logFilePaths: LogFilePaths = {
    app: options?.logFilePath ?? LOG_FILE_PATH,
    cron: options?.cronLogFilePath ?? CRON_LOG_FILE_PATH,
  };
  const oauthServer = mcpConfig ? new OAuthServer(mcpConfig) : undefined;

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

  app.use(denyFraming);
  // before the basic auth: AI assistants have tokens of their own instead of the login of a user
  app.use(getAssistantsRouter(oauthServer, logFilePaths));

  app.use(crossSiteRequestGuard);
  // before the basic auth, as it rejects even valid credentials
  app.use(logoutChallenge);
  app.use(
    basicAuth({
      challenge: true,
      realm: BASIC_AUTH_REALM,
      unauthorizedResponse: getUnauthorizedResponse,
      users: Object.entries(USERS).reduce(
        (acc, [name, { password }]) => {
          acc[name] = password;
          return acc;
        },
        {} as Record<string, string>,
      ),
    }),
  );

  app.use(express.json({ limit: "5mb" }));
  app.use(express.static(STATIC_FILE_ROOT));
  app.use("/api/users", usersRouter);
  app.use("/api/clients", clientsRouter);
  app.use("/api/orders", ordersRouter);
  app.use("/api/articles", articlesRouter);
  app.use("/api/documents", documentsRouter);
  app.use("/api/logs", getLogsRouter(logFilePaths));
  app.use("/api/sql", sqlRouter);
  app.use("/api/database", databaseRouter);
  app.use("/api/fail2ban", fail2banRouter);
  app.use("/api/oauth", getOAuthRouter(oauthServer));
  // unknown API routes must not fall through to the frontend's index.html
  app.use("/api", (_req, _res, next) => next(new ApiError(ErrorCode.ROUTE_NOT_FOUND, 404)));
  app.use(apiErrorHandler);

  // this "catch all" route is required for frontend routing
  app.get("/{*splat}", (_, res) => {
    res.sendFile(path.resolve(path.join(STATIC_FILE_ROOT, "index.html")));
  });

  return app;
}
