import express from "express";
import basicAuth from "express-basic-auth";
import { z } from "zod";

import { getMcpHandler } from "@/assistants/mcpServer";
import {
  ALL_SCOPES,
  DOCUMENT_PDF_PATH,
  MCP_PATH,
  OAuthError,
  OAuthServer,
  getScopes,
} from "@/assistants/oauthServer";
import { checkPermissionMiddleware } from "@/authorization";
import { getAppDataSource } from "@/db";
import { getDocumentPdfFilename, isZugferdCreditNote } from "@/global/documentFilename";
import { ErrorCode, UserPermissions } from "@/global/types/backendTypes";
import { ApiError } from "@/helpers/apiErrors";
import { findDocuments } from "@/helpers/documents";
import { logWarn } from "@/helpers/logging";
import { LogFilePaths } from "@/helpers/readLogs";
import { renderSinglePDF } from "@/pdf/documentPDF";
import {
  ApprovalPayload,
  AuthorizationPayload,
  approvalPayload,
  authorizationPayload,
  registerClientPayload,
  tokenPayload,
} from "@/schemas/oauth";

const PROTECTED_RESOURCE_PATH = "/.well-known/oauth-protected-resource";
const AUTHORIZATION_SERVER_PATH = "/.well-known/oauth-authorization-server";

/** Like `parsePayload`, but with an error that OAuth clients understand. */
function parseOAuthPayload<Schema extends z.ZodType>(schema: Schema, value: unknown) {
  const result = schema.safeParse(value ?? {});
  if (!result.success) {
    const [issue] = result.error.issues;
    throw new OAuthError("invalid_request", `${issue.path.join(".")}: ${issue.message}`);
  }
  return result.data;
}

const oauthErrorHandler: express.ErrorRequestHandler = (error, _req, res, next) => {
  if (!(error instanceof OAuthError)) return next(error);
  logWarn(`OAuth: ${error.code} - ${error.message}`);
  res.status(400).json({ error: error.code, error_description: error.message });
};

const notFound: express.RequestHandler = (_req, _res, next) =>
  next(new ApiError(ErrorCode.ROUTE_NOT_FOUND, 404));

/**
 * What the servers of the AI assistants call, before the Basic Auth: the login of a user is no login here.
 * Without `oauthServer` the access is off and everything answers 404, not the 401 of the Basic Auth,
 * so that assistants that were connected before do not go on trying.
 */
export function getAssistantsRouter(
  oauthServer: OAuthServer | undefined,
  logFilePaths: LogFilePaths,
): express.Router {
  const router = express.Router();
  if (!oauthServer) {
    router.all(
      [
        MCP_PATH,
        DOCUMENT_PDF_PATH,
        "/api/oauth/{*path}",
        `${PROTECTED_RESOURCE_PATH}{/*path}`,
        AUTHORIZATION_SERVER_PATH,
      ],
      notFound,
    );
    return router;
  }

  const { publicUrl } = oauthServer.config;
  const { mcpUrl } = oauthServer;

  // Tells the assistants where to log in (RFC 9728): they try the path with the one of the MCP endpoint first.
  router.get(
    [PROTECTED_RESOURCE_PATH, `${PROTECTED_RESOURCE_PATH}${MCP_PATH}`],
    (_req: express.Request, res: express.Response) => {
      res.json({
        resource: mcpUrl,
        authorization_servers: [publicUrl],
        scopes_supported: ALL_SCOPES,
        bearer_methods_supported: ["header"],
      });
    },
  );

  // Tells the assistants how to log in (RFC 8414).
  router.get(AUTHORIZATION_SERVER_PATH, (_req: express.Request, res: express.Response) => {
    res.json({
      issuer: publicUrl,
      // a page of the web interface
      authorization_endpoint: `${publicUrl}/oauth/authorize`,
      token_endpoint: `${publicUrl}/api/oauth/token`,
      registration_endpoint: `${publicUrl}/api/oauth/register`,
      response_types_supported: ["code"],
      response_modes_supported: ["query"],
      grant_types_supported: ["authorization_code", "refresh_token"],
      code_challenge_methods_supported: ["S256"],
      token_endpoint_auth_methods_supported: ["none"],
      scopes_supported: ALL_SCOPES,
      authorization_response_iss_parameter_supported: true,
    });
  });

  // anyone can send requests here, so the bodies are limited to a small size
  router.post(
    "/api/oauth/register",
    express.json({ limit: "20kb" }),
    (req: express.Request, res: express.Response) => {
      res
        .status(201)
        .json(oauthServer.register(parseOAuthPayload(registerClientPayload, req.body)));
    },
  );
  router.post(
    "/api/oauth/token",
    express.urlencoded({ extended: false, limit: "20kb" }),
    async (req: express.Request, res: express.Response) => {
      const tokens = await oauthServer.issueTokens(parseOAuthPayload(tokenPayload, req.body));
      res.setHeader("Cache-Control", "no-store");
      res.json(tokens);
    },
  );

  const handleMcp = getMcpHandler(oauthServer, logFilePaths);
  router.all(
    MCP_PATH,
    async (req: express.Request, res: express.Response, next: express.NextFunction) => {
      const token = /^Bearer\s+(\S+)$/i.exec(req.headers.authorization ?? "")?.[1];
      const connection = token && (await oauthServer.verifyAccessToken(token));
      if (!connection) {
        const metadataUrl = `${publicUrl}${PROTECTED_RESOURCE_PATH}${MCP_PATH}`;
        const error = token ? ', error="invalid_token"' : "";
        res
          .status(401)
          .set(
            "WWW-Authenticate",
            `Bearer resource_metadata="${metadataUrl}", scope="${ALL_SCOPES.join(" ")}"${error}`,
          )
          .end();
        return;
      }
      res.locals.assistantUser = connection.user_name; // for the request log
      Object.assign(req, {
        auth: {
          token,
          clientId: connection.id,
          scopes: getScopes(connection.can_write),
          extra: { connection },
        },
      });
      next();
    },
    express.json({ limit: "1mb" }),
    (req: express.Request, res: express.Response) => handleMcp(req, res, req.body),
  );

  // The link that `get_document_pdf` gives to the user. The token in it is the login, so that it also opens on a device
  // where the user is not logged in; it is no 401 without a valid one, as there is nothing to log in to.
  router.get(DOCUMENT_PDF_PATH, async (req: express.Request, res: express.Response) => {
    const { token } = req.query;
    const link = typeof token === "string" && (await oauthServer.verifyPdfToken(token));
    const [found] = link ? await findDocuments(getAppDataSource(), link.kind, { id: link.id }) : [];
    res.setHeader("Cache-Control", "no-store");
    if (!link || !found) {
      res
        .status(404)
        .type("text/plain")
        .send("Dieser Link ist nicht mehr gültig. Der Assistent kann einen neuen erstellen.");
      return;
    }
    res.locals.assistantUser = link.connection.user_name; // for the request log
    const pdf = await renderSinglePDF(found);
    const filename = getDocumentPdfFilename(
      link.id,
      link.kind,
      isZugferdCreditNote(found.document),
    );
    res.contentType("application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    res.send(pdf);
  });

  router.use(oauthErrorHandler);
  return router;
}

/** What the web interface calls, with the login of the user. */
export function getOAuthRouter(oauthServer: OAuthServer | undefined): express.Router {
  const router = express.Router();
  if (!oauthServer) return router;

  const getUserName = (req: express.Request) =>
    (req as unknown as basicAuth.IBasicAuthedRequest).auth.user;

  router.use("/authorization", checkPermissionMiddleware(UserPermissions.ASSISTANTS_CONNECT));
  router.get("/authorization", (req: express.Request, res: express.Response) => {
    const payload: AuthorizationPayload = parseOAuthPayload(authorizationPayload, req.query);
    res.json(oauthServer.describeRequest(payload, getUserName(req)));
  });
  router.post("/authorization", (req: express.Request, res: express.Response) => {
    const payload: ApprovalPayload = parseOAuthPayload(approvalPayload, req.body);
    res.json({ redirectTo: oauthServer.approve(payload, getUserName(req)) });
  });

  router.use("/connections", checkPermissionMiddleware(UserPermissions.ASSISTANTS_MANAGE));
  router.get("/connections", async (_req: express.Request, res: express.Response) => {
    res.json(await oauthServer.listConnections());
  });
  router.delete(
    "/connections/:id",
    async (req: express.Request<{ id: string }>, res: express.Response) => {
      await oauthServer.disconnect(req.params.id, getUserName(req));
      res.status(204).end();
    },
  );

  router.use(oauthErrorHandler);
  return router;
}
