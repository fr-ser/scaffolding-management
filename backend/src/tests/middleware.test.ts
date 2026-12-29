import { Server } from "node:http";

import express from "express";
import { afterAll, afterEach, beforeAll, describe, expect, test, vi } from "vitest";

import { ErrorCode } from "@/global/types/backendTypes";
import { ApiError } from "@/helpers/apiErrors";
import * as logging from "@/helpers/logging";
import { apiErrorHandler, getRequestLogLevel, requestLogger } from "@/helpers/middleware";
import { getBaseUrl, listen } from "@/tests/api-utils";

let server: Server;
let baseUrl: string;

beforeAll(async () => {
  const app = express();
  app.get("/custom", (_, __, next) => {
    next(new ApiError(ErrorCode.INVALID_INVOICE, 400, "The item unit is required."));
  });
  app.get("/default", (_, __, next) => {
    next(new ApiError(ErrorCode.ENTITY_NOT_FOUND, 404));
  });
  app.get("/server-error", (_, __, next) => {
    next(new ApiError(ErrorCode.INTERNAL, 500));
  });
  app.get("/unexpected", (_, __, next) => {
    next(new Error("Internal detail"));
  });
  app.use(apiErrorHandler);
  server = await listen(app);
  baseUrl = getBaseUrl(server);
});

afterAll(() => {
  server.close();
});

afterEach(() => {
  vi.restoreAllMocks();
});

test("includes explicitly provided error details", async () => {
  const logWarn = vi.spyOn(logging, "logWarn");
  const response = await fetch(`${baseUrl}/custom`);
  expect(response.status).toBe(400);
  expect(await response.json()).toEqual({
    error: { code: ErrorCode.INVALID_INVOICE, detail: "The item unit is required." },
  });
  expect(logWarn).toHaveBeenCalledWith(
    expect.stringContaining("INVALID_INVOICE - Error: The item unit is required."),
  );
});

test("omits messages for default and unexpected errors", async () => {
  const expected = [
    { path: "/default", status: 404, code: ErrorCode.ENTITY_NOT_FOUND },
    { path: "/unexpected", status: 500, code: ErrorCode.INTERNAL },
  ];
  for (const { path, status, code } of expected) {
    const response = await fetch(`${baseUrl}${path}`);
    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({ error: { code } });
  }
});

test("logs client errors as warnings and server errors as errors", async () => {
  const logWarn = vi.spyOn(logging, "logWarn");
  const logError = vi.spyOn(logging, "logError");

  await fetch(`${baseUrl}/default`);
  expect(logWarn).toHaveBeenCalledWith(expect.stringContaining("ENTITY_NOT_FOUND"));
  expect(logError).not.toHaveBeenCalled();

  await fetch(`${baseUrl}/server-error`);
  expect(logError).toHaveBeenCalledWith(expect.stringContaining("INTERNAL"));

  await fetch(`${baseUrl}/unexpected?page=1`);
  expect(logError).toHaveBeenCalledWith(
    "Unexpected error in GET /unexpected?page=1",
    expect.objectContaining({ message: "Internal detail" }),
  );
});

describe("request logger", () => {
  let loggedServer: Server;

  beforeAll(async () => {
    const app = express();
    app.use(requestLogger);
    app.get("/ok", (_, res) => {
      res.send("ok");
    });
    app.get("/not-found", (_, res) => {
      res.status(404).send("not found");
    });
    app.get("/failed", (_, res) => {
      res.status(500).send("failed");
    });
    loggedServer = await listen(app);
  });

  afterAll(() => {
    loggedServer.close();
  });

  /** The request log lines morgan writes to stdout while fetching the path. */
  async function getRequestLogLines(path: string): Promise<string[]> {
    const lines: string[] = [];
    const write = vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
      if (String(chunk).includes(` ${path} `)) lines.push(String(chunk).trimEnd());
      return true;
    });
    await (await fetch(`${getBaseUrl(loggedServer)}${path}`)).text();
    // morgan writes when the response has finished
    await vi.waitFor(() => expect(lines).toHaveLength(1));
    write.mockRestore();
    return lines;
  }

  test("starts every line with the timestamp and the level of the response", async () => {
    const levels = {
      "/ok": "INFO",
      "/not-found": "WARN",
      "/failed": "ERROR",
    };
    for (const [path, level] of Object.entries(levels)) {
      const [line] = await getRequestLogLines(path);
      expect(logging.getLogLevel(line)).toBe(level);
      expect(line).toContain(` GET ${path} `);
    }
  });
});

describe("getRequestLogLevel", () => {
  function getLevel(
    statusCode: number,
    options: { authorization?: string; sent?: boolean; loggedOut?: boolean } = {},
  ) {
    const req = { headers: { authorization: options.authorization } } as express.Request;
    const res = {
      statusCode,
      headersSent: options.sent ?? true,
      locals: { loggedOut: options.loggedOut },
    } as unknown as express.Response;
    return getRequestLogLevel(req, res);
  }

  test("is an error for server errors and a warning for client errors", () => {
    expect(getLevel(200)).toBe("INFO");
    expect(getLevel(304)).toBe("INFO");
    expect(getLevel(400)).toBe("WARN");
    expect(getLevel(404)).toBe("WARN");
    expect(getLevel(500)).toBe("ERROR");
    expect(getLevel(503)).toBe("ERROR");
  });

  test("is a warning for rejected credentials but not for the browser's first request", () => {
    expect(getLevel(401, { authorization: "Basic abc" })).toBe("WARN");
    expect(getLevel(401)).toBe("INFO");
  });

  test("is no warning for the expired token of an AI assistant", () => {
    expect(getLevel(401, { authorization: "Bearer abc" })).toBe("INFO");
  });

  test("is no warning for the rejection that completes a logout", () => {
    expect(getLevel(401, { authorization: "Basic abc", loggedOut: true })).toBe("INFO");
  });

  test("is a warning if the client closed the connection before the response", () => {
    expect(getLevel(200, { sent: false })).toBe("WARN");
  });
});
