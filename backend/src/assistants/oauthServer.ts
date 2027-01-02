import { createHash, createHmac, randomBytes, randomUUID } from "node:crypto";

import { LessThan } from "typeorm";

import { USERS, getPermissionsForUser } from "@/authorization";
import { McpConfig, isLoopbackUrl } from "@/config";
import { getAppDataSource } from "@/db";
import { AssistantConnection } from "@/db/entities/assistant_connection";
import { DocumentKind } from "@/global/types/appTypes";
import {
  AssistantAccessRequest,
  AssistantConnections,
  ErrorCode,
  UserPermissions,
} from "@/global/types/backendTypes";
import { ApiError } from "@/helpers/apiErrors";
import { logInfo, logWarn } from "@/helpers/logging";
import {
  ApprovalPayload,
  AuthorizationPayload,
  CodePayload,
  RefreshPayload,
  RegisterClientPayload,
  TokenPayload,
} from "@/schemas/oauth";

import { readToken, safeCompare, signToken } from "./signedToken";

export const MCP_PATH = "/api/mcp";
export const DOCUMENT_PDF_PATH = `${MCP_PATH}/document-pdf`;
const READ_SCOPE = "read";
/** Every assistant is offered both; whether it gets to write is up to the user, not to what it asks for. */
export const ALL_SCOPES = [READ_SCOPE, "write"];
export const getScopes = (canWrite: boolean) => (canWrite ? ALL_SCOPES : [READ_SCOPE]);

// all in seconds
const ACCESS_TOKEN_LIFETIME = 60 * 60;
/** Short, as whoever has the link gets the file, and long enough for the user to open it later in the chat. */
export const PDF_LINK_LIFETIME = 60 * 60;
const AUTHORIZATION_CODE_LIFETIME = 60;
/** An assistant that is not used for this long has to be connected again. */
const CONNECTION_LIFETIME = 30 * 24 * 60 * 60;
/** The last use is stored at most this often. */
const LAST_USE_INTERVAL = 60;
/** How long a replaced refresh token still works, for an assistant that did not receive the new one. */
const REFRESH_RETRY_TIME = 2 * 60;

type OAuthErrorCode =
  | "invalid_request"
  | "invalid_client"
  | "invalid_grant"
  | "invalid_target"
  | "invalid_redirect_uri";

/** An error that OAuth clients understand (RFC 6749, section 5.2), always with the status 400. */
export class OAuthError extends Error {
  constructor(
    public code: OAuthErrorCode,
    description: string,
  ) {
    super(description);
  }
}

interface RegisteredClient {
  client_name: string;
  redirect_uris: string[];
}

interface AuthorizationCode {
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  userName: string;
  canWrite: boolean;
  validUntil: number;
}

interface PdfLink {
  connectionId: string;
  kind: DocumentKind;
  id: string;
  validUntil: number;
}

interface TokenResponse {
  access_token: string;
  token_type: "Bearer";
  expires_in: number;
  refresh_token: string;
  scope: string;
}

const getNow = () => Date.now() / 1000;
const getHash = (value: string) => createHash("sha256").update(value).digest("base64url");
const getRandomToken = () => randomBytes(32).toString("base64url");
const getShortId = (id: string) => id.slice(0, 8);
const getConnections = () => getAppDataSource().getRepository(AssistantConnection);

/** An assistant in the log, with the start of the connection id, as one user can connect several. */
export function describeConnection(
  connection: Pick<AssistantConnection, "id" | "client_name">,
): string {
  return `"${connection.client_name}" (${getShortId(connection.id)})`;
}

/** Programs on the user's computer listen on a different port every time (RFC 8252, section 7.3). */
function isSameRedirect(registered: string, requested: string): boolean {
  if (registered === requested) return true;
  if (!URL.canParse(requested)) return false;
  const [registeredUrl, requestedUrl] = [new URL(registered), new URL(requested)];
  if (!isLoopbackUrl(registeredUrl) || !isLoopbackUrl(requestedUrl)) return false;
  registeredUrl.port = requestedUrl.port;
  return registeredUrl.href === requestedUrl.href;
}

/**
 * The OAuth login of AI assistants: the user allows the access in the browser with their normal login,
 * and the assistant gets tokens that only work for MCP and are no login for the rest of the API.
 */
export class OAuthServer {
  readonly mcpUrl: string;
  // in memory: they are used within seconds, and after a restart the user connects once more
  private readonly codes = new Map<string, AuthorizationCode>();

  constructor(readonly config: McpConfig) {
    this.mcpUrl = `${config.publicUrl}${MCP_PATH}`;
  }

  /**
   * Anyone may register a client, so nothing is stored: the client id is the signed registration itself.
   * A client only gets access once a user allows it.
   */
  register(payload: RegisterClientPayload) {
    // some assistants also register addresses for their other programs, which are left out
    const redirectUris = payload.redirect_uris.filter((uri) => this.isAllowedRedirect(uri));
    if (redirectUris.length === 0) {
      throw new OAuthError("invalid_redirect_uri", "The redirect host is not allowed");
    }
    // the name is logged and shown to the user, so it is kept to plain characters
    const name = payload.client_name
      ?.replace(/[^\p{L}\p{N} ._()-]/gu, "")
      .trim()
      .slice(0, 50);
    const client: RegisteredClient = {
      client_name: name || new URL(redirectUris[0]).hostname,
      redirect_uris: redirectUris,
    };
    return {
      client_id: signToken(client, this.getKey("client")),
      ...client,
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      scope: ALL_SCOPES.join(" "),
    };
  }

  /** Checks the request that brought the user here and says what the user is asked to allow. */
  describeRequest(payload: AuthorizationPayload, userName: string): AssistantAccessRequest {
    const client = this.checkRequest(payload);
    return {
      clientName: client.client_name,
      redirectHost: new URL(payload.redirect_uri).hostname,
      cancelUrl: this.getRedirectUrl(payload, { error: "access_denied" }),
      userName,
    };
  }

  /** The user allowed the access: returns the address that hands the assistant its authorization code. */
  approve(payload: ApprovalPayload, userName: string): string {
    this.checkRequest(payload);

    const now = getNow();
    for (const [code, { validUntil }] of this.codes) {
      if (validUntil < now) this.codes.delete(code);
    }
    const code = getRandomToken();
    this.codes.set(code, {
      clientId: payload.client_id,
      redirectUri: payload.redirect_uri,
      codeChallenge: payload.code_challenge,
      userName,
      canWrite: payload.allow_write,
      validUntil: now + AUTHORIZATION_CODE_LIFETIME,
    });
    return this.getRedirectUrl(payload, { code });
  }

  issueTokens(payload: TokenPayload): Promise<TokenResponse> {
    this.checkResource(payload.resource);
    return payload.grant_type === "refresh_token"
      ? this.refresh(payload)
      : this.exchangeCode(payload);
  }

  /** The connection of this access token, or undefined if it is not valid (any more). */
  async verifyAccessToken(token: string): Promise<AssistantConnection | undefined> {
    const content = readToken<{ connectionId: string; validUntil: number }>(
      token,
      this.getKey("access"),
    );
    if (!content || content.validUntil < getNow()) return undefined;
    return this.findActiveConnection(content.connectionId);
  }

  /** The address of the PDF of this document, which works without a login until the link expires. */
  getPdfUrl(connection: AssistantConnection, kind: DocumentKind, id: string): string {
    const link: PdfLink = {
      connectionId: connection.id,
      kind,
      id,
      validUntil: getNow() + PDF_LINK_LIFETIME,
    };
    const url = new URL(DOCUMENT_PDF_PATH, this.config.publicUrl);
    url.searchParams.set("token", signToken(link, this.getKey("pdf")));
    return url.toString();
  }

  /**
   * The document of the link and the connection that made it, or undefined if the link is not valid (any more).
   * It also ends with the connection, and when the user may not see documents any more.
   */
  async verifyPdfToken(token: string) {
    const link = readToken<PdfLink>(token, this.getKey("pdf"));
    if (!link || link.validUntil < getNow()) return undefined;
    const connection = await this.findActiveConnection(link.connectionId);
    if (
      !connection ||
      !getPermissionsForUser(connection.user_name).includes(UserPermissions.DOCUMENTS_VIEW)
    ) {
      return undefined;
    }
    return { connection, kind: link.kind, id: link.id };
  }

  /**
   * Signs a record that this connection created, so that only whoever got the key can delete it (see deletion.ts).
   * Short, as the assistant has to copy it.
   */
  signDeletion(connection: AssistantConnection, record: unknown[]): string {
    return createHmac("sha256", this.getKey("deletion"))
      .update(JSON.stringify([connection.id, ...record]))
      .digest()
      .subarray(0, 16)
      .toString("base64url");
  }

  /** The assistants that still have access, of all users, the last used first. */
  async listConnections(): Promise<AssistantConnections> {
    const connections = await getConnections().find({ order: { last_use: "DESC" } });
    return {
      mcpUrl: this.mcpUrl,
      connections: connections
        .filter((connection) => this.isActive(connection))
        .map(({ id, client_name, user_name, can_write, created_at, last_use }) => ({
          id,
          shortId: getShortId(id),
          clientName: client_name,
          userName: user_name,
          canWrite: can_write,
          createdAt: created_at,
          lastUse: last_use,
        })),
    };
  }

  /** Ends the access at once, as every request looks up its connection. */
  async disconnect(id: string, disconnectedBy: string): Promise<void> {
    const connection = await getConnections().findOneBy({ id });
    if (!connection) throw new ApiError(ErrorCode.ENTITY_NOT_FOUND, 404);
    await getConnections().delete({ id });
    logInfo(
      `${disconnectedBy} disconnected the assistant ${describeConnection(connection)} of ${connection.user_name}`,
    );
  }

  async recordUse({ id }: AssistantConnection): Promise<void> {
    const now = getNow();
    await getConnections().update(
      { id, last_use: LessThan(now - LAST_USE_INTERVAL) },
      { last_use: now },
    );
  }

  private async exchangeCode(payload: CodePayload): Promise<TokenResponse> {
    const code = this.codes.get(payload.code);
    // works only once, also if the rest of the request is wrong
    this.codes.delete(payload.code);
    if (
      !code ||
      code.validUntil < getNow() ||
      code.clientId !== payload.client_id ||
      code.redirectUri !== payload.redirect_uri ||
      !safeCompare(getHash(payload.code_verifier), code.codeChallenge)
    ) {
      throw new OAuthError("invalid_grant", "The authorization code is not valid");
    }

    const now = getNow();
    await getConnections().delete({ valid_until: LessThan(now) });
    const refreshToken = getRandomToken();
    const connection = await getConnections().save({
      id: randomUUID(),
      user_name: code.userName,
      client_id: payload.client_id,
      client_name: this.readClient(payload.client_id).client_name,
      can_write: code.canWrite,
      credentials_hash: this.getCredentialsHash(code.userName),
      refresh_token_hash: getHash(refreshToken),
      last_refresh: now,
      last_use: now,
      valid_until: now + CONNECTION_LIFETIME,
    });
    const host = new URL(code.redirectUri).hostname;
    logInfo(
      `${code.userName} connected the assistant ${describeConnection(connection)}, which returned to ${host}, ` +
        (connection.can_write ? "to read and change data" : "to read data"),
    );
    return this.getTokenResponse(connection, refreshToken);
  }

  /** Every refresh replaces the refresh token, so a stolen one is noticed when both sides use it. */
  private async refresh(payload: RefreshPayload): Promise<TokenResponse> {
    const tokenHash = getHash(payload.refresh_token);
    const connection = await getConnections().findOne({
      where: [
        { client_id: payload.client_id, refresh_token_hash: tokenHash },
        { client_id: payload.client_id, previous_refresh_token_hash: tokenHash },
      ],
    });
    if (!connection) throw new OAuthError("invalid_grant", "The refresh token is not valid");

    const now = getNow();
    const isReplaced = connection.refresh_token_hash !== tokenHash;
    const isRetry = now - connection.last_refresh < REFRESH_RETRY_TIME;
    if ((isReplaced && !isRetry) || !this.isActive(connection)) {
      await getConnections().delete({ id: connection.id });
      logWarn(
        `Disconnected the assistant ${describeConnection(connection)} of ${connection.user_name}: ` +
          (isReplaced ? "refresh token used again" : "no longer valid"),
      );
      throw new OAuthError("invalid_grant", "The refresh token is not valid");
    }

    const newToken = getRandomToken();
    const result = await getConnections().update(
      // only the token that was just read, as another request may have replaced it in the meantime
      { id: connection.id, refresh_token_hash: connection.refresh_token_hash },
      {
        refresh_token_hash: getHash(newToken),
        previous_refresh_token_hash: connection.refresh_token_hash,
        last_refresh: now,
        valid_until: now + CONNECTION_LIFETIME,
      },
    );
    if (!result.affected) return this.refresh(payload);
    logInfo(
      `The assistant ${describeConnection(connection)} of ${connection.user_name} got new tokens`,
    );
    return this.getTokenResponse(connection, newToken);
  }

  private getTokenResponse(
    { id, can_write }: Pick<AssistantConnection, "id" | "can_write">,
    refreshToken: string,
  ): TokenResponse {
    return {
      access_token: signToken(
        { connectionId: id, validUntil: getNow() + ACCESS_TOKEN_LIFETIME },
        this.getKey("access"),
      ),
      token_type: "Bearer",
      expires_in: ACCESS_TOKEN_LIFETIME,
      refresh_token: refreshToken,
      // tells the assistant when it got less than it asked for
      scope: getScopes(can_write).join(" "),
    };
  }

  private async findActiveConnection(id: string): Promise<AssistantConnection | undefined> {
    const connection = await getConnections().findOneBy({ id });
    return connection && this.isActive(connection) ? connection : undefined;
  }

  /** Whether the connection has not expired and its user still has the same password and may connect assistants. */
  private isActive(connection: AssistantConnection): boolean {
    return (
      connection.valid_until >= getNow() &&
      connection.credentials_hash === this.getCredentialsHash(connection.user_name) &&
      getPermissionsForUser(connection.user_name).includes(UserPermissions.ASSISTANTS_CONNECT)
    );
  }

  private getCredentialsHash(userName: string): string {
    return createHmac("sha256", this.getKey("credentials"))
      .update(JSON.stringify([userName, USERS[userName]?.password]))
      .digest("base64url");
  }

  private checkRequest(payload: AuthorizationPayload): RegisteredClient {
    const client = this.readClient(payload.client_id);
    const isRegistered = client.redirect_uris.some((uri) =>
      isSameRedirect(uri, payload.redirect_uri),
    );
    // checked again, as the allowed hosts may have changed since the registration
    if (!isRegistered || !this.isAllowedRedirect(payload.redirect_uri)) {
      throw new OAuthError("invalid_request", "The redirect URI is not valid");
    }
    this.checkResource(payload.resource);
    return client;
  }

  private readClient(clientId: string): RegisteredClient {
    const client = readToken<RegisteredClient>(clientId, this.getKey("client"));
    if (!client) throw new OAuthError("invalid_client", "The client is not registered");
    return client;
  }

  private checkResource(resource: string | undefined) {
    if (resource && resource.replace(/\/$/, "") !== this.mcpUrl) {
      throw new OAuthError("invalid_target", `Only ${this.mcpUrl} is offered`);
    }
  }

  private isAllowedRedirect(uri: string): boolean {
    if (!URL.canParse(uri)) return false;
    const url = new URL(uri);
    if (url.username || url.password || url.hash) return false;
    if (isLoopbackUrl(url)) return true;
    return url.protocol === "https:" && this.config.redirectHosts.includes(url.host);
  }

  private getRedirectUrl(
    payload: AuthorizationPayload,
    result: { code: string } | { error: string },
  ): string {
    const url = new URL(payload.redirect_uri);
    const params = { ...result, state: payload.state, iss: this.config.publicUrl };
    for (const [name, value] of Object.entries(params)) {
      if (value !== undefined) url.searchParams.set(name, value);
    }
    return url.toString();
  }

  /** A key per purpose, so that no token works in place of another one. */
  private getKey(purpose: "client" | "access" | "credentials" | "pdf" | "deletion"): string {
    return createHmac("sha256", this.config.secret).update(purpose).digest("hex");
  }
}
