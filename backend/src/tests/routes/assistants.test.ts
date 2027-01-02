import { createHash, randomBytes } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import {
  type ClientOptions,
  Client as McpClient,
  type OAuthClientProvider,
  type OAuthDiscoveryState,
  type StoredOAuthClientInformation,
  type StoredOAuthTokens,
  StreamableHTTPClientTransport,
  UnauthorizedError,
} from "@modelcontextprotocol/client";
import { In } from "typeorm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";

import { signToken } from "@/assistants/signedToken";
import {
  MCP_CONFIG,
  SYSADMIN_USER,
  USER_ADMIN_NAME,
  USER_EMPLOYEE_NAME,
  USER_INVOICING_NAME,
  USER_PARTNER_NAME,
} from "@/config";
import { Article } from "@/db/entities/article";
import { AssistantConnection } from "@/db/entities/assistant_connection";
import { Client } from "@/db/entities/client";
import { Offer } from "@/db/entities/offer";
import { Order } from "@/db/entities/order";
import { InvoiceItem } from "@/db/entities/order_items";
import { ArticleKind, DocumentKind, PaymentStatus } from "@/global/types/appTypes";
import { getBusinessDate } from "@/helpers/dates";
import { deleteFile, getFilesInFolder } from "@/services/dropbox";
import { TestApp, getBaseUrl, useTestApp } from "@/tests/api-utils";
import {
  getClient,
  getInvoice,
  getOfferDocument,
  getOrder,
  getOverdueNoticeDocument,
  saveEInvoiceDocument,
} from "@/tests/factories";

vi.mock("@/services/dropbox", () => ({ deleteFile: vi.fn(), getFilesInFolder: vi.fn() }));

const BASE_URL = MCP_CONFIG!.publicUrl; // of .env.development
const MCP_URL = `${BASE_URL}/api/mcp`;
const CLAUDE_REDIRECT = "https://claude.ai/api/mcp/auth_callback";
const MINUTE = 60_000;

const verifier = randomBytes(32).toString("base64url");
const getAuthorizationRequest = (clientId: string) => ({
  response_type: "code",
  client_id: clientId,
  redirect_uri: CLAUDE_REDIRECT,
  code_challenge: createHash("sha256").update(verifier).digest("base64url"),
  code_challenge_method: "S256",
  state: "some-state",
  scope: "read",
  resource: MCP_URL,
});

/** What an assistant and its user send to the app. */
function getAssistant(app: TestApp) {
  /** Without the login of a user, like an assistant. */
  async function request(path: string, init: RequestInit = {}) {
    const response = await fetch(`${getBaseUrl(app.server)}${path}`, init);
    const text = await response.text();
    // MCP answers are event streams for clients with an older version of the protocol
    const isJson = response.headers.get("content-type")?.includes("application/json");
    return {
      status: response.status,
      headers: response.headers,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      body: (isJson ? JSON.parse(text) : text) as any,
    };
  }

  const register = (redirectUris = [CLAUDE_REDIRECT], clientName: string | undefined = "Claude") =>
    request("/api/oauth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        client_name: clientName,
        redirect_uris: redirectUris,
        token_endpoint_auth_method: "none", // unknown parameters are ignored
      }),
    });
  const getClientId = async (...args: Parameters<typeof register>) =>
    (await register(...args)).body.client_id as string;

  const authorize = (clientId: string, changes = {}, userName = USER_ADMIN_NAME) =>
    app.send("api/oauth/authorization", {
      method: "POST",
      userName,
      body: { ...getAuthorizationRequest(clientId), ...changes },
    });
  /** The user allows the access; returns the code that the assistant gets. */
  async function getCode(clientId: string, userName?: string, canWrite?: boolean) {
    const { body } = await authorize(clientId, { allow_write: canWrite }, userName);
    return new URL(body.redirectTo).searchParams.get("code")!;
  }

  const requestToken = (params: Record<string, string>) =>
    request("/api/oauth/token", { method: "POST", body: new URLSearchParams(params) });
  const exchange = (clientId: string, code: string, changes = {}) =>
    requestToken({
      grant_type: "authorization_code",
      client_id: clientId,
      redirect_uri: CLAUDE_REDIRECT,
      code_verifier: verifier,
      code,
      resource: MCP_URL,
      ...changes,
    });
  const refresh = (clientId: string, refreshToken: string) =>
    requestToken({ grant_type: "refresh_token", client_id: clientId, refresh_token: refreshToken });

  async function connect(userName?: string, canWrite?: boolean) {
    const clientId = await getClientId();
    const code = await getCode(clientId, userName, canWrite);
    const { body: tokens } = await exchange(clientId, code);
    return { clientId, code, tokens };
  }

  const sendMcp = (accessToken: string, method: string, params = {}) =>
    request("/api/mcp", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: "application/json, text/event-stream",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    });
  const listTools = (accessToken: string) => sendMcp(accessToken, "tools/list");
  const callTool = (accessToken: string) =>
    sendMcp(accessToken, "tools/call", { name: "search_clients", arguments: {} });

  return {
    request,
    register,
    getClientId,
    authorize,
    getCode,
    exchange,
    refresh,
    connect,
    listTools,
    callTool,
  };
}

/** Goes through the whole login the way an assistant does: discovery, registration, consent and tokens. */
async function connectMcpClient(
  app: TestApp,
  userName = USER_ADMIN_NAME,
  canWrite = false,
  clientOptions: ClientOptions = {},
) {
  let clientInformation: StoredOAuthClientInformation | undefined;
  let tokens: StoredOAuthTokens | undefined;
  let codeVerifier = "";
  let discoveryState: OAuthDiscoveryState | undefined;
  let authorizationUrl: URL | undefined;
  const authProvider: OAuthClientProvider = {
    redirectUrl: "http://localhost:3118/callback",
    clientMetadata: {
      client_name: "Test assistant",
      redirect_uris: ["http://localhost:3118/callback"],
    },
    clientInformation: () => clientInformation,
    saveClientInformation: (information) => {
      clientInformation = information;
    },
    tokens: () => tokens,
    saveTokens: (newTokens) => {
      tokens = newTokens;
    },
    redirectToAuthorization: (url) => {
      authorizationUrl = url;
    },
    saveCodeVerifier: (newVerifier) => {
      codeVerifier = newVerifier;
    },
    codeVerifier: () => codeVerifier,
    saveDiscoveryState: (state) => {
      discoveryState = state;
    },
    discoveryState: () => discoveryState,
  };
  const newClient = () => new McpClient({ name: "test", version: "1.0.0" }, clientOptions);
  const newTransport = () =>
    new StreamableHTTPClientTransport(new URL(MCP_URL), {
      authProvider,
      // the test app listens on another port than its public address says
      fetch: (url, init) => {
        const { pathname, search } = new URL(url);
        return fetch(`${getBaseUrl(app.server)}${pathname}${search}`, init);
      },
    });

  const transport = newTransport();
  await expect(newClient().connect(transport)).rejects.toThrow(UnauthorizedError);
  expect(authorizationUrl?.pathname).toBe("/oauth/authorize");
  const { body } = await app.send("api/oauth/authorization", {
    method: "POST",
    userName,
    body: { ...Object.fromEntries(authorizationUrl!.searchParams), allow_write: canWrite },
  });
  await transport.finishAuth(new URL(body.redirectTo).searchParams);

  const client = newClient();
  await client.connect(newTransport());

  /** The answer of a tool, or its error message. */
  async function call(name: string, args: Record<string, unknown> = {}) {
    const { content, isError } = await client.callTool({ name, arguments: args });
    const [part] = content;
    if (part.type !== "text") throw new Error("expected a text");
    return isError ? part.text : JSON.parse(part.text);
  }
  return { client, call };
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const setClock = (now: number) => vi.useFakeTimers({ toFake: ["Date"], now });

describe("tools of AI assistants", () => {
  const logDirectory = mkdtempSync(path.join(os.tmpdir(), "assistant-logs-test-"));
  const logFilePath = path.join(logDirectory, "app.log");
  const cronLogFilePath = path.join(logDirectory, "cron.log");
  const app = useTestApp({ logFilePath, cronLogFilePath });

  afterAll(() => rm(logDirectory, { recursive: true }));

  const SHARED_TOOLS = [
    "get_client",
    "get_document",
    "get_document_pdf",
    "get_order",
    "report_overdue_orders",
    "report_prepared_orders",
    "search_clients",
    "search_documents",
    "search_earlier_items",
    "search_orders",
  ];

  test("ends the requests that wait for new tools, as they would delay every stop of the app", async () => {
    const { client } = await connectMcpClient(app, USER_ADMIN_NAME, false, {
      versionNegotiation: { mode: "auto" },
    });
    const subscription = await client.listen({ toolsListChanged: true });
    expect(await subscription.closed).toBe("graceful");
  });

  test.each([
    [USER_ADMIN_NAME, [...SHARED_TOOLS, "search_articles"]],
    [USER_PARTNER_NAME, [...SHARED_TOOLS, "search_articles"]],
    // may also query the database and read the logs, like on the debug page
    [SYSADMIN_USER!.name, [...SHARED_TOOLS, "search_articles", "query_database", "read_logs"]],
    // may not see the price list
    [USER_INVOICING_NAME, SHARED_TOOLS],
  ])("only read, and only what %s may see", async (userName, expectedTools) => {
    const { client } = await connectMcpClient(app, userName);
    const { tools } = await client.listTools();

    expect(tools.map(({ name }) => name).sort()).toEqual([...expectedTools].sort());
    for (const tool of tools) {
      expect(tool.title, tool.name).toBeTruthy();
      expect(tool.annotations, tool.name).toMatchObject({
        readOnlyHint: true,
        destructiveHint: false,
      });
    }
    await client.close();
  });

  test("return clients, orders and articles", async () => {
    const owner = getClient({ first_name: "Ada", last_name: "Miller" });
    const order = await getOrder({ client: owner, title: "Roof repair" }, app.dataSource);
    await getOrder({ title: "Another job" }, app.dataSource);
    const invoice = await getInvoice(
      { order_id: order.id, status: PaymentStatus.open, payment_target: "2022-01-01" },
      app.dataSource,
    );
    await app.dataSource.getRepository(Article).save({
      id: "R1",
      kind: ArticleKind.item,
      title: "Rent",
      description: "Rent per week",
      unit: "m²",
      price: 1.5,
    });
    const { client, call } = await connectMcpClient(app);
    const list = (item: object) => ({ data: [item], totalCount: 1 });

    expect(await call("search_clients", { search: "Ada Mil" })).toMatchObject(
      list({ id: owner.id, last_name: "Miller" }),
    );
    expect(await call("get_client", { id: owner.id })).toMatchObject({
      first_name: "Ada",
      // not the Unix seconds of the database
      created_at: expect.stringMatching(/^\d{4}-\d\d-\d\dT.*Z$/),
    });
    expect(await call("search_orders", { clientId: owner.id })).toMatchObject(
      list({ title: "Roof repair", client: { id: owner.id }, invoices: [{ id: invoice.id }] }),
    );
    for (const search of ["Roof", "miller ADA"]) {
      expect(await call("search_orders", { search })).toMatchObject(list({ id: order.id }));
    }
    expect(await call("get_order", { id: order.id })).toMatchObject({
      client: { id: owner.id },
      invoices: [{ id: invoice.id, items: [] }],
    });
    expect(await call("report_overdue_orders")).toMatchObject(
      list({ id: order.id, invoices: [{ id: invoice.id }] }),
    );
    expect(await call("report_overdue_orders", { search: "unknown" })).toEqual({
      data: [],
      totalCount: 0,
    });
    expect(await call("report_prepared_orders", { limit: 1, page: 3 })).toEqual({
      data: [],
      totalCount: 2,
    });
    expect(await call("search_articles", { search: "week" })).toMatchObject(
      list({ id: "R1", price: 1.5 }),
    );
    await client.close();
  });

  test("also return records that are only like the search text", async () => {
    const owner = getClient({
      first_name: "Jörg",
      last_name: "Kruschinski",
      company_name: undefined,
    });
    const order = await getOrder({ client: owner, title: "Lindenallee" }, app.dataSource);
    await getInvoice(
      { order_id: order.id, status: PaymentStatus.open, payment_target: "2022-01-01" },
      app.dataSource,
    );
    await saveEInvoiceDocument(app.dataSource, { id: "2023-07-01", order_id: order.id });
    await app.dataSource.getRepository(Article).save({
      id: "R7",
      kind: ArticleKind.item,
      title: "Gitterträger",
      description: "Description",
      unit: "lfm",
    });
    const { client, call } = await connectMcpClient(app);
    const similar = (item: object) => ({ data: [], totalCount: 0, similar: [item] });

    expect(await call("search_clients", { search: "Joerg Krushinski" })).toEqual(
      similar({
        id: owner.id,
        first_name: "Jörg",
        last_name: "Kruschinski",
        company_name: null,
        street_and_number: owner.street_and_number ?? null,
        city: owner.city ?? null,
      }),
    );
    // not again if it is found, nor for a page after the first
    expect(await call("search_clients", { search: "Kruschinski" })).not.toHaveProperty("similar");
    expect(await call("search_clients", { search: "Krushinski", page: 2 })).toEqual({
      data: [],
      totalCount: 0,
    });
    expect(await call("search_articles", { search: "Gittertreger" })).toMatchObject(
      similar({ id: "R7" }),
    );
    for (const search of ["Krushinski", "Lindenalee"]) {
      for (const tool of ["search_orders", "report_prepared_orders", "report_overdue_orders"]) {
        expect(await call(tool, { search }), tool).toMatchObject(similar({ id: order.id }));
      }
      expect(await call("search_documents", { search })).toMatchObject(
        similar({ document: { id: "2023-07-01" } }),
      );
    }
    const other = await getOrder({}, app.dataSource);
    for (const args of [
      { search: "Krushinski", clientId: other.client_id },
      { search: "Fischer" },
      { search: "2023-07-9" }, // another document
    ]) {
      expect(await call("search_orders", args)).toEqual({ data: [], totalCount: 0 });
    }
    await client.close();
  });

  test("return what was charged for before", async () => {
    const order = await getOrder({ title: "Gable" }, app.dataSource);
    const other = await getOrder({}, app.dataSource);
    const charge = async (order_id: string, invoice_date: string, item: object) => {
      const { id: invoice_id } = await getInvoice({ order_id, invoice_date }, app.dataSource);
      await app.dataSource.getRepository(InvoiceItem).save({
        kind: ArticleKind.item,
        title: "Fangnetz",
        description: "Net for the roof",
        unit: "lfm",
        amount: 10,
        invoice_id,
        ...item,
      });
    };
    await charge(order.id, "2026-12-02", { price: 9, title: "fangnetz ", description: "Latest" });
    await charge(other.id, "2026-12-01", { price: 8, unit: "Stck" });
    await charge(order.id, "2025-12-01", { price: 7, title: "Hammer", description: "Tool" });
    await charge(order.id, "2026-12-03", { kind: ArticleKind.heading, unit: null, amount: null });
    await app.dataSource.getRepository(Article).save({
      id: "R8",
      kind: ArticleKind.item,
      title: "Fangnetz",
      description: "Description",
      unit: "lfm",
      price: 8.85,
    });
    const searches = ["Fang Netz", "Tool", "Unknown"];
    const latest = {
      price: 9,
      unit: "lfm",
      amount: 10,
      invoice_date: "2026-12-02",
      order_id: order.id,
      order_title: "Gable",
    };

    const { client, call } = await connectMcpClient(app);
    expect(await call("search_earlier_items", { searches })).toMatchObject([
      {
        search: "Fang Netz",
        items: [
          {
            title: "fangnetz",
            description: "Latest",
            times_charged: 2,
            latest_charges: [latest, { price: 8, unit: "Stck", order_id: other.id }],
            articles: [{ id: "R8", unit: "lfm", price: 8.85 }],
          },
        ],
      },
      // by the description, as no title fits
      { search: "Tool", items: [{ title: "Hammer", articles: [] }] },
      { search: "Unknown", items: [] },
    ]);
    const [ofClient] = await call("search_earlier_items", { searches, clientId: order.client_id });
    expect(ofClient.items[0]).toMatchObject({ times_charged: 1, latest_charges: [latest] });
    await client.close();

    // may not see the price list
    const invoicing = await connectMcpClient(app, USER_INVOICING_NAME);
    const [withoutArticles] = await invoicing.call("search_earlier_items", { searches });
    expect(withoutArticles.items[0].latest_charges[0]).toEqual(latest);
    expect(withoutArticles.items[0]).not.toHaveProperty("articles");
    await invoicing.client.close();
  });

  test("return the titles first that were charged most often", async () => {
    const charge = async (invoice_date: string, title: string) => {
      const { id: invoice_id } = await getInvoice({ invoice_date }, app.dataSource);
      const item = { kind: ArticleKind.item, title, description: "Description", invoice_id };
      await app.dataSource.getRepository(InvoiceItem).save({ ...item, unit: "KW", price: 1 });
    };
    await charge("2026-10-01", "Standzeit");
    await charge("2026-10-02", "Standzeit");
    await charge("2026-12-01", "Standzeit Haus 13");
    const { client, call } = await connectMcpClient(app);
    const [{ items }] = await call("search_earlier_items", { searches: ["Standzeit"] });
    expect(items).toMatchObject([
      { title: "Standzeit", times_charged: 2 },
      { title: "Standzeit Haus 13", times_charged: 1 },
    ]);
    await client.close();
  });

  test("return the whole price list at once", async () => {
    const { client, call } = await connectMcpClient(app);
    const { data, totalCount } = await call("search_articles", { limit: 100 });
    expect(data).toHaveLength(totalCount);
    expect(await call("search_orders", { limit: 26 })).toContain("limit");
    await client.close();
  });

  test("return documents with their totals", async () => {
    const invoice = await saveEInvoiceDocument(app.dataSource, {
      id: "2024-01-01",
      client_id: "K900",
    });
    await saveEInvoiceDocument(app.dataSource, {
      id: "2024-01-02",
      client_id: "K900",
      client_reverse_vat: true,
    });
    await getOfferDocument({ id: "A2024-01-01", client_id: "K901" }, app.dataSource);
    await getOverdueNoticeDocument(
      {
        id: "M2024-01-01",
        client_id: "K900",
        invoice_documents: [invoice],
        notice_costs: 5,
        default_interest: 1,
      },
      app.dataSource,
    );
    const { client, call } = await connectMcpClient(app);
    const getIds = async (args: object) =>
      (await call("search_documents", { ...args })).data.map(
        ({ document }: { document: { id: string } }) => document.id,
      );

    expect((await getIds({ clientId: "K900" })).sort()).toEqual([
      "2024-01-01",
      "2024-01-02",
      "M2024-01-01",
    ]);
    expect(await getIds({ clientId: "K901", kind: DocumentKind.invoice })).toEqual([]);
    expect(await call("search_documents", { search: "A2024", kind: "Angebot" })).toMatchObject({
      data: [{ kind: "Angebot", document: { id: "A2024-01-01" } }],
      totalCount: 1,
    });
    // every document is on exactly one page
    const pages = await Promise.all(
      [1, 2, 3].map((page) => getIds({ clientId: "K900", limit: 1, page })),
    );
    expect(pages.flat().sort()).toEqual(["2024-01-01", "2024-01-02", "M2024-01-01"]);

    // two pieces for 10 euros each
    expect(await call("get_document", { kind: "Rechnung", id: "2024-01-01" })).toMatchObject({
      document: { items: [{ title: "Work", price: 10, amount: 2 }] },
      totals: { net: 20, vat: 3.8, gross: 23.8 },
    });
    expect(await call("get_document", { kind: "Rechnung", id: "2024-01-02" })).toMatchObject({
      totals: { net: 20, vat: 0, gross: 20 },
    });
    expect(await call("get_document", { kind: "Mahnung", id: "M2024-01-01" })).toMatchObject({
      document: { invoice_documents: [{ id: "2024-01-01" }] },
      totals: { net: 20, vat: 3.8, amountDue: 29.8 },
    });
    await client.close();
  });

  describe("SQL queries", () => {
    test("return the columns and rows of a statement", async () => {
      const order = await getOrder({ title: "Chimney" }, app.dataSource);
      const { client, call } = await connectMcpClient(app, SYSADMIN_USER!.name);
      expect(
        await call("query_database", {
          sql: `SELECT id, title FROM "order" WHERE id = '${order.id}'`,
        }),
      ).toEqual({ columns: ["id", "title"], rows: [[order.id, "Chimney"]], truncated: false });
      await client.close();
    });

    test("cannot change data, also with write access, and explain what is wrong", async () => {
      const order = await getOrder({ title: "Unchanged" }, app.dataSource);
      const { client, call } = await connectMcpClient(app, SYSADMIN_USER!.name, true);
      const run = (sql: string) => call("query_database", { sql });

      expect(await run(`UPDATE "order" SET title = 'Changed'`)).toBe(
        "Only statements that return rows are allowed (e.g. SELECT)",
      );
      expect(await run(`UPDATE "order" SET title = 'Changed' RETURNING id`)).toMatch(/readonly/);
      expect(await run("SELECT 1; SELECT 2")).toMatch(/more than one statement/);
      expect(await run("SELEKT 1")).toMatch(/syntax error/);
      expect(
        (await app.dataSource.getRepository(Order).findOneByOrFail({ id: order.id })).title,
      ).toBe("Unchanged");
      await client.close();
    });

    test("are described as not meant for the daily work", async () => {
      const { client } = await connectMcpClient(app, SYSADMIN_USER!.name);
      const { tools } = await client.listTools();
      expect(tools.find(({ name }) => name === "query_database")?.description).toContain(
        "never for the daily work",
      );
      await client.close();
    });

    test("do not work for an assistant of another user", async () => {
      const { client } = await connectMcpClient(app, USER_ADMIN_NAME, true);
      await expect(
        client.callTool({ name: "query_database", arguments: { sql: "SELECT 1" } }),
      ).rejects.toThrow("query_database");
      await client.close();
    });
  });

  describe("Logs", () => {
    const write = (logLines: string[], cronLines: string[] = []) =>
      Promise.all([
        writeFile(logFilePath, logLines.map((line) => `${line}\n`).join("")),
        writeFile(cronLogFilePath, cronLines.map((line) => `${line}\n`).join("")),
      ]);

    test("return the filtered lines of the app and the cron jobs", async () => {
      const [start, request, failure] = [
        "2026-01-01T10:00:00.000Z INFO  Starting application",
        "2026-01-01T10:00:02.000Z INFO  GET /api/clients 500",
        "2026-01-01T10:00:03.000Z ERROR Something failed",
      ];
      await write([start, request, failure], ["2026-01-01T10:00:01.000Z ERROR Backup failed"]);
      const cronFailure = "2026-01-01T10:00:01.000Z ERROR [cron] Backup failed";
      const { client, call } = await connectMcpClient(app, SYSADMIN_USER!.name);
      const read = (input: Record<string, unknown>) => call("read_logs", input);

      expect(await read({})).toEqual({
        totalCount: 4,
        lines: [start, cronFailure, request, failure],
      });
      expect(await read({ level: "error" })).toEqual({
        totalCount: 2,
        lines: [cronFailure, failure],
      });
      expect(await read({ level: "error", source: "app", context: 1 })).toEqual({
        totalCount: 2,
        lines: [request, failure],
      });
      expect(await read({ grep: "FAILED", ignoreCase: true, exclude: "cron" })).toEqual({
        totalCount: 1,
        lines: [failure],
      });
      expect(await read({ grep: "nothing like this" })).toEqual({ totalCount: 0, lines: [] });
      await client.close();
    });

    test("return only the last lines and say how many there are", async () => {
      await write(
        Array.from({ length: 150 }, (_, index) => `2026-01-01T10:00:00.000Z INFO  ${index}`),
      );
      const { client, call } = await connectMcpClient(app, SYSADMIN_USER!.name);

      const latest = await call("read_logs", {});
      expect(latest.totalCount).toBe(150);
      expect(latest.lines).toHaveLength(100);
      expect(latest.lines.at(-1)).toMatch(/ 149$/);
      expect((await call("read_logs", { tail: 1 })).lines).toEqual([latest.lines.at(-1)]);
      await client.close();
    });

    test("explain what is wrong with a regular expression", async () => {
      await write(["a".repeat(50) + "!"]);
      const { client, call } = await connectMcpClient(app, SYSADMIN_USER!.name);
      expect(await call("read_logs", { grep: "(" })).toBe("Invalid regular expression in 'grep'");
      expect(await call("read_logs", { grep: "(a+)+$" })).toBe(
        "The regular expression in 'grep' takes too long",
      );
      await client.close();
    });

    test("do not work for an assistant of another user", async () => {
      const { client } = await connectMcpClient(app, USER_ADMIN_NAME, true);
      await expect(client.callTool({ name: "read_logs", arguments: {} })).rejects.toThrow(
        "read_logs",
      );
      await client.close();
    });
  });

  describe("PDF files", () => {
    const invoiceId = "2024-02-01";

    beforeAll(async () => {
      const order = await getOrder({}, app.dataSource);
      const invoice = await getInvoice({ order_id: order.id }, app.dataSource);
      await saveEInvoiceDocument(app.dataSource, {
        id: invoiceId,
        order_id: order.id,
        invoice_id: invoice.id,
      });
    });

    async function getLink() {
      const { client, call } = await connectMcpClient(app);
      const link = await call("get_document_pdf", { kind: "Rechnung", id: invoiceId });
      await client.close();
      return link as { filename: string; downloadUrl: string; validMinutes: number };
    }
    /** Opens the link without a login; the test app listens on another port than its public address says. */
    const open = (downloadUrl: string) => {
      const { pathname, search } = new URL(downloadUrl);
      return fetch(`${getBaseUrl(app.server)}${pathname}${search}`);
    };

    test("are downloaded with a link that needs no login", async () => {
      const link = await getLink();
      expect(link).toMatchObject({ filename: `${invoiceId}_ZUGFeRD.pdf`, validMinutes: 60 });
      expect(link.downloadUrl.startsWith(`${BASE_URL}/api/mcp/document-pdf?token=`)).toBe(true);

      const response = await open(link.downloadUrl);

      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toContain("application/pdf");
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(response.headers.get("content-disposition")).toBe(
        `attachment; filename="${link.filename}"`,
      );
      const pdf = Buffer.from(await response.arrayBuffer());
      expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
      expect(pdf.includes("factur-x.xml")).toBe(true);
    });

    test("are refused once the link has expired", async () => {
      const { downloadUrl } = await getLink();
      const now = Date.now();

      setClock(now + 59 * MINUTE);
      expect((await open(downloadUrl)).status).toBe(200);
      setClock(now + 61 * MINUTE);
      const response = await open(downloadUrl);

      expect(response.status).toBe(404);
      expect(await response.text()).toContain("nicht mehr gültig");
    });

    test("are refused once the assistant is disconnected", async () => {
      const { downloadUrl } = await getLink();
      await app.dataSource.getRepository(AssistantConnection).clear();

      expect((await open(downloadUrl)).status).toBe(404);
    });

    test("are refused with a changed link or another token", async () => {
      const { downloadUrl } = await getLink();
      const [content, signature] = new URL(downloadUrl).searchParams.get("token")!.split(".");
      const link = JSON.parse(Buffer.from(content, "base64url").toString());
      const changed = Buffer.from(JSON.stringify({ ...link, id: "2024-01-01" }));
      const { tokens } = await getAssistant(app).connect();

      for (const query of [
        "",
        "?token=",
        "?token=a&token=b",
        `?token=${changed.toString("base64url")}.${signature}`,
        `?token=${tokens.access_token}`,
      ]) {
        const response = await open(`${BASE_URL}/api/mcp/document-pdf${query}`);
        expect(response.status, query).toBe(404);
      }
    });

    test("are no access to MCP", async () => {
      const { downloadUrl } = await getLink();
      const token = new URL(downloadUrl).searchParams.get("token")!;

      expect((await getAssistant(app).listTools(token)).status).toBe(401);
    });
  });

  test("answer unknown ids and invalid arguments with an error", async () => {
    const { client, call } = await connectMcpClient(app);
    expect(await call("get_document_pdf", { kind: "Mahnung", id: "X" })).toBe("Record not found");
    expect(await call("get_order", { id: "A99999" })).toBe("Record not found");
    expect(await call("get_client", { id: "K99999" })).toBe("Record not found");
    expect(await call("get_document", { kind: "Mahnung", id: "X" })).toBe("Record not found");
    await client.close();
  });

  test.each([
    ["a limit that is too large", "search_orders", { limit: 1000 }, "limit"],
    // these returned the orders of all clients
    ["a misspelled filter", "search_orders", { client_id: "K1" }, "client_id"],
    ["a filter that does not exist", "search_orders", { status: "Gesperrt" }, "status"],
    ["an empty filter", "search_orders", { clientId: " " }, "clientId"],
    ["a filter of a tool without one", "report_overdue_orders", { clientId: "K1" }, "clientId"],
    ["a search that is too long", "search_clients", { search: "x".repeat(201) }, "search"],
  ])("reject %s and name it", async (_, name, args, field) => {
    const { client, call } = await connectMcpClient(app);
    const message = await call(name, args);
    expect(message).toContain("Invalid arguments");
    expect(message).toContain(field);
    await client.close();
  });

  test("tell assistants that there are no other arguments", async () => {
    const { client } = await connectMcpClient(app);
    const { tools } = await client.listTools();
    for (const tool of tools) {
      expect(tool.inputSchema, tool.name).toMatchObject({ additionalProperties: false });
    }
    await client.close();
  });
});

describe("tools of AI assistants that change data", () => {
  const app = useTestApp();
  const connectWriter = (userName = USER_ADMIN_NAME) => connectMcpClient(app, userName, true);
  const item = {
    kind: ArticleKind.item,
    title: "Work",
    description: "Set up",
    unit: "m²",
    price: 10,
    amount: 50,
  };
  const heading = { kind: ArticleKind.heading, title: "Note", description: "Text" };

  const SUB_ORDER_TOOLS = ["offer", "invoice", "credit_note", "overdue_notice"].flatMap((name) => [
    `create_${name}`,
    `update_${name}`,
  ]);
  const ALL_TOOLS = [
    ...SUB_ORDER_TOOLS,
    "delete_created_record",
    "create_article",
    "create_client",
    "create_order",
    "issue_document",
    "update_article",
    "update_client",
    "update_order",
  ];

  test.each([
    [USER_ADMIN_NAME, ALL_TOOLS],
    [USER_PARTNER_NAME, ALL_TOOLS],
    [SYSADMIN_USER!.name, ALL_TOOLS],
    // may neither create orders nor edit clients and articles
    [
      USER_INVOICING_NAME,
      [...SUB_ORDER_TOOLS, "delete_created_record", "issue_document", "update_order"],
    ],
  ])("exist only as far as %s may change the data", async (userName, expectedTools) => {
    const { client } = await connectWriter(userName);
    const { tools } = await client.listTools();
    const writeTools = tools.filter(({ annotations }) => !annotations?.readOnlyHint);
    expect(writeTools.map(({ name }) => name).sort()).toEqual([...expectedTools].sort());
    for (const tool of writeTools) {
      expect(tool.inputSchema, tool.name).toMatchObject({ additionalProperties: false });
      expect(tool.annotations?.destructiveHint, tool.name).toBe(!tool.name.startsWith("create_"));
    }
    expect(client.getInstructions()).toContain("allowed to create and change data");
    await client.close();
  });

  test.each([true, false])(
    "come with instructions that Claude Code does not cut off (changes allowed: %s)",
    async (canWrite) => {
      const MAX_LENGTH = 4096;
      const { client } = await connectMcpClient(app, USER_ADMIN_NAME, canWrite);
      expect(client.getInstructions()!.length).toBeLessThanOrEqual(MAX_LENGTH);
      await client.close();
    },
  );

  test("do not work for an assistant that may only read", async () => {
    const { client } = await connectMcpClient(app);
    expect(client.getInstructions()).toContain("allowed only to read");
    await expect(
      client.callTool({ name: "create_client", arguments: { last_name: "Reader" } }),
    ).rejects.toThrow("create_client");
    expect(await app.dataSource.getRepository(Client).countBy({ last_name: "Reader" })).toBe(0);
    await client.close();
  });

  test("create and change clients, articles and orders", async () => {
    const { client, call } = await connectWriter();

    const owner = await call("create_client", { first_name: "Ada", last_name: " Miller " });
    expect(owner).toMatchObject({ id: expect.stringMatching(/^K\d+$/), last_name: "Miller" });
    expect(await call("update_client", { id: owner.id, first_name: null, city: "Ulm" })).toEqual({
      ...(await call("get_client", { id: owner.id })),
      first_name: null,
      last_name: "Miller",
      city: "Ulm",
    });

    const article = await call("create_article", { ...heading, title: "Rent" });
    expect(
      await call("update_article", { id: article.id, kind: "Artikel", unit: "KW", price: 5 }),
    ).toMatchObject({ title: "Rent", kind: "Artikel", unit: "KW", price: 5 });

    const order = await call("create_order", { client_id: owner.id, title: "Roof" });
    // like a new order in the web interface
    expect(order).toMatchObject({
      id: expect.stringMatching(/^A\d+$/),
      status: "Angebot",
      can_have_cash_discount: false,
      discount_duration: 7,
      discount_percentage: 0,
    });
    expect(await call("update_order", { id: order.id, status: "Fertig" })).toMatchObject({
      status: "Fertig",
      title: "Roof",
      client: { id: owner.id },
    });
    await client.close();
  });

  test("ask before they create a possible duplicate", async () => {
    const { client, call } = await connectWriter();
    const lines: string[] = [];
    for (const method of ["log", "warn"] as const) {
      vi.spyOn(console, method).mockImplementation((line) => lines.push(String(line)));
    }
    const data = { first_name: "Grace", last_name: "Doe", mobile_phone: "0151 / 234567" };
    const { id } = await call("create_client", data);

    for (const duplicate of [
      { first_name: "GRACE", last_name: "doe" },
      { company_name: "Doe, Grace", landline_phone: "+49 151 234567" },
    ]) {
      const refusal = await call("create_client", duplicate);
      expect(refusal).toContain("Not saved");
      expect(refusal).toContain(`"id":"${id}"`);
    }
    // the existing records are personal data
    expect(lines.join("\n")).toContain("POSSIBLE_DUPLICATE");
    expect(lines.join("\n")).not.toMatch(/Grace|234567/);
    expect(await call("create_client", { ...data, last_name: "Roe" })).toContain("Not saved");
    expect(await call("create_client", { ...data, confirmed_new: true })).toHaveProperty("id");

    const order = await call("create_order", { client_id: id, title: "Main Street 1" });
    const repeated = { client_id: id, title: "main street 1" };
    expect(await call("create_order", repeated)).toContain(`"id":"${order.id}"`);
    expect(await call("create_order", { ...repeated, confirmed_new: true })).toHaveProperty("id");
    expect(await call("create_order", { client_id: id, title: "Main Street 2" })).toHaveProperty(
      "id",
    );
    await client.close();
  });

  test("run one after another when they come in one request", async () => {
    const order = await getOrder({}, app.dataSource);
    const { connect, request } = getAssistant(app);
    const { tokens } = await connect(USER_ADMIN_NAME, true);
    const calls = [
      ["create_client", { last_name: "One" }],
      ["create_offer", { order_id: order.id, items: [item] }],
      ["update_offer", { id: 99999, items: [item] }], // fails
      ["create_client", { last_name: "Two" }],
      ["create_offer", { order_id: order.id, items: [item] }],
    ];
    const { body } = await request("/api/mcp", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${tokens.access_token}`,
        Accept: "application/json, text/event-stream",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(
        calls.map(([name, args], id) => ({
          jsonrpc: "2.0",
          id,
          method: "tools/call",
          params: { name, arguments: args },
        })),
      ),
    });

    expect(body.match(/"isError":true/g)).toHaveLength(1);
    const { manager } = app.dataSource;
    expect(await manager.countBy(Client, { last_name: In(["One", "Two"]) })).toBe(2);
    expect(await manager.countBy(Offer, { order_id: order.id })).toBe(2);
  });

  test("create and change offers and invoices like the forms of the web interface", async () => {
    const order = await getOrder({}, app.dataSource);
    const { client, call } = await connectWriter(USER_INVOICING_NAME);

    const offer = await call("create_offer", {
      order_id: order.id,
      offer_date: "2026-12-20",
      items: [heading, item],
    });
    expect(offer).toMatchObject({ status: "-", offer_valid_until: "2027-01-03" });
    expect(offer.items).toMatchObject([
      heading,
      item,
      { title: "Hinweis Standmiete", description: expect.stringContaining("10%") },
    ]);

    // the note of the copied items is replaced by the one for the new net sum
    const [, , { title, description }] = offer.items;
    const invoice = await call("create_invoice", {
      order_id: order.id,
      invoice_date: "2026-12-30",
      service_dates: ["2026-12-01"],
      items: [
        { ...item, amount: 500 },
        { kind: "Hinweis", title, description },
      ],
    });
    expect(invoice).toMatchObject({ status: "-", payment_target: "2027-01-06" });
    expect(invoice.items).toMatchObject([
      { amount: 500 },
      { title: "Hinweis Standmiete", description: expect.stringContaining(" 5%") },
    ]);

    // the items stay without new ones
    const paid = await call("update_invoice", { id: invoice.id, status: "Bezahlt" });
    expect(paid).toMatchObject({ status: "Bezahlt", items: invoice.items });
    const withoutNote = await call("create_offer", {
      order_id: order.id,
      items: [item],
      rental_note: false,
    });
    expect(withoutNote).toMatchObject({ offer_date: getBusinessDate() });
    expect(withoutNote.items).toHaveLength(1);
    await client.close();
  });

  test("change items without losing one that the assistant forgot", async () => {
    const order = await getOrder({}, app.dataSource);
    const { client, call } = await connectWriter();
    const offer = await call("create_offer", { order_id: order.id, items: [heading, item] });
    const update = (args: object) => call("update_offer", { id: offer.id, ...args });
    const getItems = async () => (await call("get_order", { id: order.id })).offers[0].items;
    const [headingId, itemId, noteId] = offer.items.map(({ id }: { id: number }) => id);

    for (const [args, reason] of [
      [{ items: [heading, item] }, `the ids ${headingId}, ${itemId}, ${noteId} are missing`],
      [{ items: [{ id: itemId }] }, `the ids ${headingId}, ${noteId} are missing`],
      [{ items: [{ id: 99999 }] }, "no items with the ids 99999"],
      [{ removed_item_ids: [itemId, itemId] }, "only be sent or removed once"],
      [{ removed_item_ids: [headingId, itemId, noteId] }, "At least one item has to stay"],
      [
        { items: [{ id: headingId, price: 5 }, { id: itemId }, { id: noteId }] },
        /items\.0: .*"price"/,
      ],
      [
        { items: [{ title: "New" }], removed_item_ids: [headingId, itemId, noteId] },
        "items.0.kind",
      ],
    ] as const) {
      expect(await update(args)).toMatch(reason);
    }
    expect(await getItems()).toEqual(offer.items);

    // moved, changed, new and unchanged ones
    const added = { ...item, title: "More work" };
    const changed = await update({
      items: [{ id: itemId, amount: 60 }, added, { id: headingId }, { id: noteId }],
    });
    expect(changed.items).toMatchObject([
      { ...item, amount: 60 },
      added,
      heading,
      { title: "Hinweis Standmiete" },
    ]);
    // the ids are new, so a repeated call changes nothing
    expect(await update({ removed_item_ids: [noteId] })).toContain("read them again");

    const removed = await update({ removed_item_ids: [changed.items[3].id] });
    expect(removed.items).toMatchObject([{ amount: 60 }, added, heading]);
    expect(await getItems()).toMatchObject(removed.items);

    const invoice = await call("create_invoice", {
      order_id: order.id,
      service_dates: ["2026-12-01"],
      items: [item, heading],
      rental_note: false,
    });
    const invoiceUpdate = { id: invoice.id, removed_item_ids: [invoice.items[1].id] };
    expect((await call("update_invoice", invoiceUpdate)).items).toMatchObject([item]);
    await client.close();
  });

  test("create and change credit notes and overdue notices of issued invoices", async () => {
    const order = await getOrder({}, app.dataSource);
    const invoice = await getInvoice({ order_id: order.id }, app.dataSource);
    const issued = await saveEInvoiceDocument(app.dataSource, {
      id: "2024-05-01",
      order_id: order.id,
      invoice_id: invoice.id,
    });
    const { client, call } = await connectWriter();

    const creditNote = await call("create_credit_note", {
      order_id: order.id,
      referenced_invoice_document_ids: [issued.id],
      items: [item, heading],
    });
    // stored as negative, like by the form
    expect(creditNote).toMatchObject({ status: "-", items: [{ price: -10, amount: 50 }, heading] });
    const [{ id: itemId }, { id: headingId }] = creditNote.items;
    expect(
      await call("update_credit_note", {
        id: creditNote.id,
        items: [{ id: headingId }, { id: itemId, price: 20 }, item],
      }),
    ).toMatchObject({
      items: [heading, { price: -20, amount: 50 }, { price: -10 }],
      referenced_invoice_document_ids: [issued.id],
    });

    const notice = await call("create_overdue_notice", {
      order_id: order.id,
      notice_date: "2026-12-30",
      invoice_documents: [issued.id],
    });
    expect(notice).toMatchObject({
      payments_until: "2026-12-30",
      payment_target: "2027-01-06",
      notice_level: "1. Mahnung",
      payment_status: "-",
      notice_costs: 0,
      invoice_documents: [{ id: issued.id }],
    });
    expect(
      await call("update_overdue_notice", { id: notice.id, payment_status: "Bezahlt" }),
    ).toMatchObject({ payment_status: "Bezahlt", invoice_documents: [{ id: issued.id }] });

    const elsewhere = await getOrder({}, app.dataSource);
    expect(
      await call("create_overdue_notice", {
        order_id: elsewhere.id,
        invoice_documents: [issued.id],
      }),
    ).toBe("Referenced invoices must exist on the same order.");
    await client.close();
  });

  test("issue documents, which get their number from the app", async () => {
    const client_id = (await getOrder({}, app.dataSource)).client_id;
    const { client, call } = await connectWriter(USER_INVOICING_NAME);
    const { client: adminClient, call: callAsAdmin } = await connectWriter();
    const order = await callAsAdmin("create_order", { client_id, title: "Roof" });
    const issue = (kind: DocumentKind, id: number, args = {}) =>
      call("issue_document", { kind, id, ...args });

    const offer = await call("create_offer", {
      order_id: order.id,
      offer_date: "2031-03-01",
      items: [item],
    });
    expect(await issue(DocumentKind.offer, offer.id)).toMatchObject({
      id: "A2031-03-01",
      document: { order_title: "Roof", items: [item, { title: "Hinweis Standmiete" }] },
      totals: { net: 500 },
    });
    // a repeated call does not issue a second one, unless it is meant
    expect(await issue(DocumentKind.offer, offer.id)).toContain("issued already: A2031-03-01");
    expect(await issue(DocumentKind.offer, offer.id, { issue_again: true })).toMatchObject({
      id: "A2031-03-02",
    });

    const invoice = await call("create_invoice", {
      order_id: order.id,
      invoice_date: "2031-03-02",
      service_dates: ["2031-03-01"],
      items: [item],
    });
    const issuedInvoice = await issue(DocumentKind.invoice, invoice.id);
    expect(issuedInvoice).toMatchObject({ id: "2031-03-01", totals: { net: 500, gross: 595 } });
    expect(await call("get_document", { kind: "Rechnung", id: "2031-03-01" })).toEqual({
      kind: "Rechnung",
      document: issuedInvoice.document,
      totals: issuedInvoice.totals,
      url: issuedInvoice.url,
    });
    // an invoice has only one, also if the assistant insists
    expect(await issue(DocumentKind.invoice, invoice.id, { issue_again: true })).toContain(
      "issued already: 2031-03-01",
    );

    const creditNote = await call("create_credit_note", {
      order_id: order.id,
      credit_date: "2031-03-03",
      referenced_invoice_document_ids: ["2031-03-01"],
      items: [{ ...item, amount: 1 }],
    });
    expect(await issue(DocumentKind.creditNote, creditNote.id)).toMatchObject({
      id: "G2031-03-01",
      totals: { net: -10 },
    });
    // so does a credit note
    expect(await issue(DocumentKind.creditNote, creditNote.id, { issue_again: true })).toContain(
      "issued already: G2031-03-01",
    );
    expect(await call("get_order", { id: order.id })).toMatchObject({
      offers: [{ documents: [{ id: "A2031-03-01" }, { id: "A2031-03-02" }] }],
      invoices: [{ documents: [{ id: "2031-03-01" }] }],
      credit_notes: [{ documents: [{ id: "G2031-03-01" }] }],
    });

    const notice = await call("create_overdue_notice", {
      order_id: order.id,
      notice_date: "2031-03-20",
      invoice_documents: ["2031-03-01"],
      notice_costs: 5,
    });
    expect(await issue(DocumentKind.overdueNotice, notice.id)).toMatchObject({
      id: "M2031-03-01",
      document: { invoice_documents: [{ id: "2031-03-01" }] },
      totals: { amountDue: 600 },
    });
    await Promise.all([client.close(), adminClient.close()]);
  });

  test.each([
    ["2031-03-01", false, { net: 500, vat: 95, gross: 595 }],
    ["2031-03-01", true, { net: 500, vat: 0, gross: 500 }],
    // the lower VAT rate counts for the day of the work
    ["2020-12-31", false, { net: 500, vat: 80, gross: 580 }],
  ])(
    "return the totals before issuing: %s, reverse VAT %s",
    async (workDate, reverse_vat, totals) => {
      const { client, call } = await connectWriter();
      const { id: client_id } = await call("create_client", {
        company_name: `Totals ${workDate} ${reverse_vat}`,
        street_and_number: "Main Street 1",
        postal_code: "12345",
        city: "Berlin",
        ...(reverse_vat && { reverse_vat, vat_id: "DE123456789" }),
      });
      const order = await call("create_order", { client_id, title: "Roof" });
      const order_id = order.id;
      const offer = await call("create_offer", { order_id, offer_date: workDate, items: [item] });
      const invoice = await call("create_invoice", {
        order_id,
        invoice_date: "2031-03-02",
        service_dates: [workDate],
        items: [item],
      });

      expect(offer.totals).toEqual(totals);
      expect(invoice.totals).toEqual(totals);
      expect(await call("get_order", { id: order_id })).toMatchObject({
        offers: [{ totals }],
        invoices: [{ totals }],
      });
      const issued = await call("issue_document", { kind: DocumentKind.invoice, id: invoice.id });
      expect(issued.totals).toEqual(totals);

      await call("create_credit_note", {
        order_id,
        credit_date: workDate,
        referenced_invoice_document_ids: [issued.id],
        items: [item],
      });
      expect(await call("get_order", { id: order_id })).toMatchObject({
        credit_notes: [{ totals: { net: -totals.net, gross: -totals.gross } }],
      });
      await client.close();
    },
  );

  test("return the pages of the records in the app", async () => {
    const { id: order_id, client_id } = await getOrder({}, app.dataSource);
    const { client, call } = await connectWriter();
    const orderUrl = `${BASE_URL}/orders/${order_id}/edit`;

    expect(await call("get_order", { id: order_id })).toHaveProperty("url", orderUrl);
    const order = await call("create_order", { client_id, title: "Pages" });
    expect(order.url).toBe(`${BASE_URL}/orders/${order.id}/edit`);
    const offer = await call("create_offer", { order_id, items: [item] });
    expect(offer.url).toBe(`${orderUrl}?kind=Angebot&subOrderId=${offer.id}`);
    expect(offer).not.toHaveProperty("order");
    const document = await call("issue_document", { kind: "Angebot", id: offer.id });
    expect(document.url).toBe(`${BASE_URL}/documents/Angebot/${document.id}`);
    expect(await call("get_document", { kind: "Angebot", id: document.id })).toHaveProperty(
      "url",
      document.url,
    );
    await client.close();
  });

  test("say why an invoice cannot be issued", async () => {
    const order = await getOrder({}, app.dataSource);
    const { client, call } = await connectWriter();
    const { id } = await call("create_invoice", {
      order_id: order.id,
      service_dates: ["2031-04-01"],
      items: [heading],
    });
    expect(await call("issue_document", { kind: "Rechnung", id })).toBe(
      "At least one invoice item is required.",
    );
    await client.close();
  });

  test.each([
    [
      "an unknown record to issue",
      "issue_document",
      { kind: "Rechnung", id: 99999 },
      "Record not found",
    ],
    ["an unknown client", "create_order", { client_id: "K99999", title: "Roof" }, "client K99999"],
    ["an unknown order", "create_offer", { order_id: "A99999", items: [item] }, "order A99999"],
    ["an unknown record", "update_offer", { id: 99999, status: "Bestätigt" }, "Record not found"],
    ["an unknown order to change", "update_order", { id: "A99999", title: "X" }, "not found"],
    ["no change", "update_client", { id: "K1" }, "nothing to change"],
    ["a client without a name", "create_client", { city: "Ulm" }, "needs a first name"],
    [
      "reverse charge without a VAT id",
      "create_client",
      { last_name: "Reverse", reverse_vat: true },
      "REVERSE_CHARGE_VAT_ID_REQUIRED",
    ],
    ["an Artikel without a unit", "create_article", { ...heading, kind: "Artikel" }, "unit"],
    ["a blank title", "create_order", { client_id: "K1", title: " " }, "title"],
    ["no items", "create_offer", { order_id: "A1", items: [] }, "items"],
    [
      "an item without a price",
      "create_offer",
      { order_id: "A1", items: [{ ...item, price: undefined }] },
      "price",
    ],
    [
      "a date that does not exist",
      "create_offer",
      { order_id: "A1", items: [item], offer_date: "2026-02-30" },
      "offer_date",
    ],
  ])("reject %s and say why", async (_, name, args, reason) => {
    const { client, call } = await connectWriter();
    expect(await call(name, args)).toContain(reason);
    await client.close();
  });

  test("keep the name that a client needs", async () => {
    const { client, call } = await connectWriter();
    const { id } = await call("create_client", { last_name: "Keeper" });
    expect(await call("update_client", { id, last_name: null })).toContain("needs a first name");
    expect(await call("get_client", { id })).toMatchObject({ last_name: "Keeper" });
    await client.close();
  });

  describe("delete what the assistant created", () => {
    interface Created {
      id: string | number;
      deletion_key: string;
    }
    type Call = Awaited<ReturnType<typeof connectWriter>>["call"];
    const remove = (call: Call, record: string, { id, deletion_key }: Created) =>
      call("delete_created_record", { record, id, deletion_key });

    beforeEach(() => {
      vi.mocked(getFilesInFolder).mockReset().mockResolvedValue([]);
      vi.mocked(deleteFile).mockReset();
    });

    /** One record of each kind that assistants can create. */
    async function createAll(call: Call): Promise<Record<string, Created>> {
      const client = await call("create_client", {
        company_name: `Mistake ${randomBytes(4).toString("hex")}`,
        street_and_number: "Main Street 1",
        postal_code: "12345",
        city: "Berlin",
      });
      const article = await call("create_article", heading);
      const order = await call("create_order", { client_id: client.id, title: "Mistake" });
      const order_id = order.id;
      const issue = (kind: DocumentKind, { id }: Created) => call("issue_document", { kind, id });

      const offer = await call("create_offer", { order_id, items: [item] });
      const offer_document = await issue(DocumentKind.offer, offer);
      const invoice = await call("create_invoice", {
        order_id,
        service_dates: ["2032-01-01"],
        items: [item],
      });
      const invoice_document = await issue(DocumentKind.invoice, invoice);
      const credit_note = await call("create_credit_note", {
        order_id,
        referenced_invoice_document_ids: [invoice_document.id],
        items: [item],
      });
      const credit_note_document = await issue(DocumentKind.creditNote, credit_note);
      const overdue_notice = await call("create_overdue_notice", {
        order_id,
        invoice_documents: [invoice_document.id],
      });
      const overdue_notice_document = await issue(DocumentKind.overdueNotice, overdue_notice);
      return {
        // in the order in which they can be deleted
        overdue_notice_document,
        overdue_notice,
        credit_note_document,
        credit_note,
        invoice_document,
        invoice,
        offer_document,
        offer,
        order,
        client,
        article,
      };
    }

    test("of every kind, but nothing that others use", async () => {
      const { client, call } = await connectWriter();
      const records = await createAll(call);

      for (const [record, reason] of [
        ["overdue_notice", "FK_CONSTRAINT_DOCUMENT"],
        ["credit_note", "FK_CONSTRAINT_DOCUMENT"],
        ["invoice_document", "FK_CONSTRAINT"],
        ["invoice", "FK_CONSTRAINT_DOCUMENT"],
        ["offer", "FK_CONSTRAINT_DOCUMENT"],
        ["order", "has offers, invoices"],
        ["client", "FK_CONSTRAINT_ORDER"],
      ]) {
        expect(await remove(call, record, records[record]), record).toContain(reason);
      }

      for (const [record, created] of Object.entries(records)) {
        expect(await remove(call, record, created), record).toEqual({
          id: created.id,
          deleted: record,
        });
        expect(await remove(call, record, created), record).toBe("Record not found");
      }
      await client.close();
    });

    test("but no order with something that the user added in the app", async () => {
      const { client_id } = await getOrder({}, app.dataSource);
      const { client, call } = await connectWriter();
      const order = await call("create_order", { client_id, title: "With a photo" });

      vi.mocked(getFilesInFolder).mockResolvedValue(["photo.jpg"]);
      expect(await remove(call, "order", order)).toContain("has attachments");
      vi.mocked(getFilesInFolder).mockResolvedValue([]);
      await getInvoice({ order_id: order.id }, app.dataSource);
      expect(await remove(call, "order", order)).toContain("has offers, invoices");

      expect(await call("get_order", { id: order.id })).toMatchObject({ invoices: [{}] });
      expect(deleteFile).not.toHaveBeenCalled();
      await client.close();
    });

    test("only with the key of this record", async () => {
      const { client, call } = await connectWriter();
      const owner = await call("create_client", { last_name: "Keyless" });
      const article = await call("create_article", heading);
      const { deletion_key } = article;
      const wrongKey = "not the one of this record";

      expect(await remove(call, "client", { ...owner, deletion_key })).toContain(wrongKey);
      expect(await remove(call, "client", { ...owner, deletion_key: "" })).toContain(wrongKey);
      expect(await remove(call, "article", owner)).toBe("Record not found");

      // other tools, which every chat can use, do not return the key
      for (const answer of [
        await call("get_client", { id: owner.id }),
        await call("update_client", { id: owner.id, city: "Ulm" }),
      ]) {
        expect(answer).toHaveProperty("id", owner.id);
        expect(answer).not.toHaveProperty("deletion_key");
      }

      // the next article gets the id of the deleted one
      expect(await remove(call, "article", article)).toHaveProperty("deleted");
      const next = await call("create_article", heading);
      expect(next.id).toBe(article.id);
      expect(await remove(call, "article", article)).toContain(wrongKey);

      expect(await app.dataSource.manager.existsBy(Client, { id: owner.id })).toBe(true);
      expect(await app.dataSource.manager.existsBy(Article, { id: next.id })).toBe(true);
      await client.close();
    });

    test("not with the key of another assistant", async () => {
      const first = await connectWriter();
      const second = await connectWriter();
      const owner = await first.call("create_client", { last_name: "First" });

      expect(await remove(second.call, "client", owner)).toContain("not the one of this record");
      expect(await app.dataSource.manager.existsBy(Client, { id: owner.id })).toBe(true);
      await Promise.all([first.client.close(), second.client.close()]);
    });

    test("only for an hour", async () => {
      const { client, call } = await connectWriter();
      const owner = await call("create_client", { last_name: "Yesterday" });
      setClock(Date.now() + 61 * MINUTE);

      expect(await remove(call, "client", owner)).toContain("more than an hour ago");
      expect(await app.dataSource.manager.existsBy(Client, { id: owner.id })).toBe(true);
      await client.close();
    });

    test("only what the user may delete", async () => {
      const { client } = await connectWriter(USER_INVOICING_NAME);
      const { tools } = await client.listTools();
      const tool = tools.find(({ name }) => name === "delete_created_record")!;
      const kinds = ["offer", "invoice", "credit_note", "overdue_notice"];
      expect(tool.inputSchema.properties!.record).toMatchObject({
        enum: [...kinds, ...kinds.map((kind) => `${kind}_document`)],
      });
      await client.close();
    });

    test("and log it without the key", async () => {
      const { client, call } = await connectWriter();
      const owner = await call("create_client", { last_name: "Logged" });
      const lines: string[] = [];
      vi.spyOn(console, "log").mockImplementation((line) => lines.push(String(line)));

      await remove(call, "client", owner);

      expect(lines.join("\n")).toMatch(
        new RegExp(`Tool delete_created_record for .* deleted client ${owner.id}$`, "m"),
      );
      expect(lines.join("\n")).not.toContain(owner.deletion_key);
      await client.close();
    });
  });

  test("are logged with the record they saved", async () => {
    const lines: string[] = [];
    const { client, call } = await connectWriter();
    vi.spyOn(console, "log").mockImplementation((line) => lines.push(String(line)));
    const { id } = await call("create_client", { last_name: "Secret" });
    expect(lines.join("\n")).toMatch(
      new RegExp(
        `Tool create_client for ${USER_ADMIN_NAME} via "Test assistant" .* saved ${id} \\(last_name\\)`,
      ),
    );

    vi.spyOn(console, "warn").mockImplementation((line) => lines.push(String(line)));
    await call("update_client", { id: "K99999", last_name: "Secret" });
    expect(lines.join("\n")).toMatch(
      /Tool update_client for .* via "Test assistant" .* rejected: /,
    );
    expect(lines.join("\n")).not.toContain("Secret");
    await client.close();
  });
});

describe("login of AI assistants", () => {
  const app = useTestApp();
  const assistant = getAssistant(app);
  const {
    request,
    register,
    getClientId,
    authorize,
    getCode,
    exchange,
    refresh,
    connect,
    listTools,
    callTool,
  } = assistant;
  const getConnections = () => app.dataSource.getRepository(AssistantConnection);

  afterEach(() => getConnections().clear());

  describe("discovery", () => {
    test("points an assistant without a token to the login, not to the basic auth", async () => {
      const response = await request("/api/mcp", { method: "POST", body: "{}" });
      expect(response.status).toBe(401);
      expect(response.headers.get("www-authenticate")).toBe(
        `Bearer resource_metadata="${BASE_URL}/.well-known/oauth-protected-resource/api/mcp", scope="read write"`,
      );
    });

    test.each(["", "/api/mcp"])(
      "describes the MCP endpoint at the well-known path%s",
      async (suffix) => {
        expect(await request(`/.well-known/oauth-protected-resource${suffix}`)).toMatchObject({
          status: 200,
          body: { resource: MCP_URL, authorization_servers: [BASE_URL] },
        });
      },
    );

    test("describes the login", async () => {
      expect(await request("/.well-known/oauth-authorization-server")).toMatchObject({
        status: 200,
        body: {
          issuer: BASE_URL,
          authorization_endpoint: `${BASE_URL}/oauth/authorize`,
          code_challenge_methods_supported: ["S256"],
          token_endpoint_auth_methods_supported: ["none"],
          scopes_supported: ["read", "write"],
        },
      });
    });
  });

  describe("registration", () => {
    test.each([
      "https://evil.example/callback",
      "https://claude.ai.evil.example/callback",
      "https://claude.ai:8443/callback",
      "https://claude.ai@evil.example/callback",
      "http://claude.ai/api/mcp/auth_callback",
      "http://localhost.evil.example/callback",
      "javascript:alert(1)",
      "not a url",
    ])("rejects the redirect to %s", async (uri) => {
      expect(await register([uri])).toMatchObject({
        status: 400,
        body: { error: "invalid_redirect_uri" },
      });
    });

    test("leaves out the redirects that are not allowed", async () => {
      const response = await register(["https://evil.example/", "http://127.0.0.1:33418/"], "");
      expect(response).toMatchObject({
        status: 201,
        body: { client_name: "127.0.0.1", redirect_uris: ["http://127.0.0.1:33418/"] },
      });
    });

    test("keeps line breaks and markup out of the name, which is logged", async () => {
      const { body } = await register([CLAUDE_REDIRECT], 'A\nB <b>"C"</b>');
      expect(body.client_name).toBe("AB bCb");
    });

    test("rejects a body that is too large or no JSON", async () => {
      const post = (body: string) =>
        request("/api/oauth/register", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body,
        });
      expect((await post(JSON.stringify({ client_name: "x".repeat(30_000) }))).status).toBe(413);
      expect((await post("{")).status).toBe(400);
      expect((await post("{}")).body.error).toBe("invalid_request");
    });

    test("stores nothing", async () => {
      expect((await register()).status).toBe(201);
      expect(await getConnections().count()).toBe(0);
    });
  });

  describe("consent", () => {
    test("tells the user who asks for access and which login is used", async () => {
      const response = await app.send("api/oauth/authorization", {
        params: getAuthorizationRequest(await getClientId()),
      });
      expect(response).toMatchObject({
        status: 200,
        body: {
          clientName: "Claude",
          redirectHost: "claude.ai",
          cancelUrl: `${CLAUDE_REDIRECT}?error=access_denied&state=some-state&iss=${encodeURIComponent(BASE_URL)}`,
          userName: USER_ADMIN_NAME,
        },
      });
    });

    test.each([
      ["only allows to read by default", undefined, "read"],
      ["only allows to read if the user chose so", false, "read"],
      ["allows to write if the user chose so", true, "read write"],
    ])("%s, whatever the assistant asks for", async (_, canWrite, scope) => {
      const clientId = await getClientId();
      const { body } = await authorize(clientId, { scope: "read write", allow_write: canWrite });
      const code = new URL(body.redirectTo).searchParams.get("code")!;
      const { body: tokens } = await exchange(clientId, code);
      expect(tokens.scope).toBe(scope);

      const { body: renewed } = await refresh(clientId, tokens.refresh_token);
      expect(renewed.scope).toBe(scope);
      expect(await getConnections().find()).toMatchObject([{ can_write: canWrite ?? false }]);
      const { body: tools } = await listTools(renewed.access_token);
      expect(tools.includes("create_client")).toBe(canWrite ?? false);
    });

    test("cannot be chosen with a parameter of the assistant, which is a string", async () => {
      expect((await authorize(await getClientId(), { allow_write: "true" })).status).toBe(400);
    });

    test("needs a login", async () => {
      const response = await fetch(`${getBaseUrl(app.server)}/api/oauth/authorization`, {
        method: "POST",
      });
      expect(response.status).toBe(401);
    });

    test("is not open to the employee", async () => {
      const clientId = await getClientId();
      const userName = USER_EMPLOYEE_NAME;
      expect((await authorize(clientId, {}, userName)).status).toBe(403);
      const description = await app.send("api/oauth/authorization", {
        userName,
        params: getAuthorizationRequest(clientId),
      });
      expect(description.status).toBe(403);
    });

    test.each([
      ["another redirect", { redirect_uri: "https://claude.ai/other" }],
      ["another resource", { resource: "https://example.com/mcp" }],
      ["an unknown client", { client_id: "unknown" }],
      ["no code challenge", { code_challenge: undefined }],
      ["a plain code challenge", { code_challenge_method: "plain" }],
    ])("rejects %s", async (_, changes) => {
      expect((await authorize(await getClientId(), changes)).status).toBe(400);
    });

    test("allows programs on the computer of the user to change the port", async () => {
      const clientId = await getClientId(["http://localhost:1111/callback"]);
      const approveFor = async (redirectUri: string) =>
        (await authorize(clientId, { redirect_uri: redirectUri })).status;
      expect(await approveFor("http://localhost:2222/callback")).toBe(200);
      expect(await approveFor("http://localhost:2222/other")).toBe(400);
    });

    test("cannot be given by another website", async () => {
      const clientId = await getClientId();
      const response = await fetch(`${getBaseUrl(app.server)}/api/oauth/authorization`, {
        method: "POST",
        headers: {
          Authorization: `Basic ${btoa(`${USER_ADMIN_NAME}:local`)}`,
          "Content-Type": "application/json",
          Origin: "https://attacker.example",
        },
        body: JSON.stringify(getAuthorizationRequest(clientId)),
      });
      expect(response.status).toBe(403);
    });
  });

  describe("tokens", () => {
    test("hands the code and the state back to the assistant", async () => {
      const { body } = await authorize(await getClientId());
      const url = new URL(body.redirectTo);
      expect(url.origin + url.pathname).toBe(CLAUDE_REDIRECT);
      expect(url.searchParams.get("state")).toBe("some-state");
      expect(url.searchParams.get("iss")).toBe(BASE_URL);
    });

    test("accepts a code only once", async () => {
      const { clientId, code } = await connect();
      expect(await exchange(clientId, code)).toMatchObject({
        status: 400,
        body: { error: "invalid_grant" },
      });
    });

    test("accepts a code only for a minute", async () => {
      const clientId = await getClientId();
      const code = await getCode(clientId);
      setClock(Date.now() + 61_000);
      expect((await exchange(clientId, code)).status).toBe(400);
    });

    test.each([
      ["code verifier", { code_verifier: "wrong" }],
      ["redirect", { redirect_uri: "https://claude.ai/other" }],
    ])("rejects a code with a wrong %s", async (_, changes) => {
      const clientId = await getClientId();
      const code = await getCode(clientId);
      expect(await exchange(clientId, code, changes)).toMatchObject({
        status: 400,
        body: { error: "invalid_grant" },
      });
      expect(await getConnections().count()).toBe(0);
    });

    test("rejects a code of another client", async () => {
      const code = await getCode(await getClientId());
      const other = await getClientId([CLAUDE_REDIRECT], "Other");
      expect((await exchange(other, code)).status).toBe(400);
    });

    test("stores no token in plain text", async () => {
      const { tokens } = await connect();
      const stored = JSON.stringify(await getConnections().find());
      expect(stored).not.toContain(tokens.refresh_token);
      expect(stored).not.toContain(tokens.access_token);
    });

    test("replaces the refresh token with every use", async () => {
      const { clientId, tokens } = await connect();
      const { status, body: renewed } = await refresh(clientId, tokens.refresh_token);
      expect(status).toBe(200);
      expect(renewed.refresh_token).not.toBe(tokens.refresh_token);
      expect((await listTools(renewed.access_token)).status).toBe(200);
      expect((await refresh(clientId, renewed.refresh_token)).status).toBe(200);
    });

    test("lets the assistant repeat a refresh whose answer got lost", async () => {
      const { clientId, tokens } = await connect();
      expect((await refresh(clientId, tokens.refresh_token)).status).toBe(200);
      expect((await refresh(clientId, tokens.refresh_token)).status).toBe(200);
    });

    test("answers two refreshes at the same time", async () => {
      const { clientId, tokens } = await connect();
      const responses = await Promise.all([
        refresh(clientId, tokens.refresh_token),
        refresh(clientId, tokens.refresh_token),
      ]);
      expect(responses.map(({ status }) => status)).toEqual([200, 200]);
    });

    test("disconnects the assistant when a replaced refresh token is used later", async () => {
      const { clientId, tokens } = await connect();
      const { body: renewed } = await refresh(clientId, tokens.refresh_token);

      setClock(Date.now() + 5 * MINUTE);
      // the use of the new token does not make it look like a retry
      expect((await callTool(renewed.access_token)).status).toBe(200);
      expect(await refresh(clientId, tokens.refresh_token)).toMatchObject({
        status: 400,
        body: { error: "invalid_grant" },
      });

      expect((await listTools(renewed.access_token)).status).toBe(401);
      expect((await refresh(clientId, renewed.refresh_token)).status).toBe(400);
    });

    test("expire after an hour, and the connection after 30 days without use", async () => {
      const { clientId, tokens } = await connect();
      const connected = Date.now();
      setClock(connected + 61 * MINUTE);
      const response = await listTools(tokens.access_token);
      expect(response.status).toBe(401);
      expect(response.headers.get("www-authenticate")).toContain('error="invalid_token"');

      setClock(connected + 31 * 24 * 60 * MINUTE);
      expect((await refresh(clientId, tokens.refresh_token)).status).toBe(400);
    });

    test.each([
      // stands for a password that was changed since
      ["the password of the user changes", { credentials_hash: "hash of the earlier password" }],
      ["the user does not exist any more", { user_name: "former user" }],
    ])("stop working when %s", async (_, changes) => {
      const { clientId, tokens } = await connect();
      expect((await listTools(tokens.access_token)).status).toBe(200);

      await getConnections().updateAll(changes);

      expect((await listTools(tokens.access_token)).status).toBe(401);
      expect((await refresh(clientId, tokens.refresh_token)).status).toBe(400);
    });
  });

  describe("connections", () => {
    const connectionsUrl = "api/oauth/connections";
    const userName = SYSADMIN_USER!.name;
    const getConnectionId = async () => (await getConnections().find())[0].id;

    test("are logged with what they do", async () => {
      const lines: string[] = [];
      vi.spyOn(console, "log").mockImplementation((line) => lines.push(String(line)));
      const { clientId, tokens } = await connect();
      expect((await callTool(tokens.access_token)).body).toContain("totalCount");
      await refresh(clientId, tokens.refresh_token);

      const name = `"Claude" (${(await getConnectionId()).slice(0, 8)})`;
      const log = lines.join("\n");
      for (const entry of [
        `${USER_ADMIN_NAME} connected the assistant ${name}, which returned to claude.ai`,
        `Tool search_clients for ${USER_ADMIN_NAME} via ${name}`,
        `The assistant ${name} of ${USER_ADMIN_NAME} got new tokens`,
      ]) {
        expect(log).toContain(entry);
      }
    });

    test("are listed for all users, but only if they still have access", async () => {
      await connect(USER_PARTNER_NAME);
      const id = await getConnectionId();
      const response = await app.send(connectionsUrl, { userName });
      expect(response.body).toEqual({
        mcpUrl: MCP_URL,
        connections: [
          {
            id,
            shortId: id.slice(0, 8),
            clientName: "Claude",
            userName: USER_PARTNER_NAME,
            canWrite: false,
            createdAt: expect.any(Number),
            lastUse: expect.any(Number),
          },
        ],
      });

      await getConnections().updateAll({ credentials_hash: "hash of the earlier password" });
      expect((await app.send(connectionsUrl, { userName })).body.connections).toEqual([]);
    });

    test("can be ended one by one, at once", async () => {
      const first = await connect();
      const id = await getConnectionId();
      const second = await connect();
      const disconnect = () => app.send(`${connectionsUrl}/${id}`, { method: "DELETE", userName });

      expect((await disconnect()).status).toBe(204);
      expect((await listTools(first.tokens.access_token)).status).toBe(401);
      expect((await refresh(first.clientId, first.tokens.refresh_token)).status).toBe(400);
      expect((await listTools(second.tokens.access_token)).status).toBe(200);
      expect((await disconnect()).status).toBe(404);
    });

    test("are only for the system administrator", async () => {
      const { tokens } = await connect();
      const connectionUrl = `${connectionsUrl}/${await getConnectionId()}`;
      for (const otherName of [
        USER_ADMIN_NAME, // also not the user who connected it
        USER_PARTNER_NAME,
        USER_INVOICING_NAME,
        USER_EMPLOYEE_NAME,
      ]) {
        expect((await app.send(connectionsUrl, { userName: otherName })).status).toBe(403);
        const response = await app.send(connectionUrl, { method: "DELETE", userName: otherName });
        expect(response.status).toBe(403);
      }
      expect((await listTools(tokens.access_token)).status).toBe(200);
    });

    test("store the last use, at most once a minute", async () => {
      const { tokens } = await connect();
      const getLastUse = async () => (await getConnections().find())[0].last_use;
      const connected = await getLastUse();

      await callTool(tokens.access_token);
      expect(await getLastUse()).toBe(connected);

      setClock((connected + 61) * 1000);
      await callTool(tokens.access_token);
      expect(await getLastUse()).toBeGreaterThanOrEqual(connected + 61);
    });
  });

  describe("separation from the login of the users", () => {
    test("the login of a user does not work for MCP", async () => {
      const response = await app.send("api/mcp", { method: "POST", body: {} });
      expect(response.status).toBe(401);
    });

    test("the token of an assistant does not work for the API", async () => {
      const { tokens } = await connect();
      for (const path of ["/api/clients", "/api/oauth/connections"]) {
        const response = await fetch(`${getBaseUrl(app.server)}${path}`, {
          headers: { Authorization: `Bearer ${tokens.access_token}` },
        });
        expect(response.status, path).toBe(401);
      }
    });

    test("only a signed access token works for MCP", async () => {
      const { clientId, tokens } = await connect();
      const content = { connectionId: await getConnectionId(), validUntil: Date.now() };
      const [payload, signature] = tokens.access_token.split(".");
      const changed = Buffer.from(JSON.stringify(content)).toString("base64url");
      for (const token of [
        clientId,
        tokens.refresh_token,
        payload,
        `${changed}.${signature}`,
        signToken(content, MCP_CONFIG!.secret),
      ]) {
        expect((await listTools(token)).status).toBe(401);
      }
    });

    const getConnectionId = async () => (await getConnections().find())[0].id;
  });
});

describe("without MCP", () => {
  const app = useTestApp({ mcpConfig: null });

  test.each([
    "/api/mcp",
    "/api/mcp/document-pdf",
    "/api/oauth/register",
    "/api/oauth/token",
    "/api/oauth/connections",
    "/.well-known/oauth-authorization-server",
    "/.well-known/oauth-protected-resource",
    "/.well-known/oauth-protected-resource/api/mcp",
  ])("%s does not exist", async (path) => {
    // also not the 401 of the basic auth, so that connected assistants give up
    const response = await fetch(`${getBaseUrl(app.server)}${path}`, {
      headers: { Authorization: "Bearer token-from-before" },
    });
    expect(response.status).toBe(404);
  });
});
