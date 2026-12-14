import { mkdtemp, rm } from "node:fs/promises";
import { Server } from "node:http";
import { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";

import { Express } from "express";
import { DataSource } from "typeorm";
import { afterAll, beforeAll } from "vitest";

import { USERS } from "@/authorization";
import { USER_ADMIN_NAME } from "@/config";
import { closeDatabase, initializeAppDataSource } from "@/db";
import { ErrorCode } from "@/global/types/backendTypes";
import { getApp } from "@/main";

export interface RequestOptions {
  userName?: string;
  method?: string;
  params?: Record<string, string>;
  body?: Record<string, unknown> | unknown[];
}

export interface TestResponse {
  status: number;
  headers: Headers;
  // Tests inspect response bodies ad hoc, like the result of `response.json()`.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  body: any;
}

export function getBaseUrl(server: Server) {
  return `http://localhost:${(server.address() as AddressInfo).port}`;
}

/** Starts the given app on a free port. */
export function listen(app: Express): Promise<Server> {
  return new Promise((resolve) => {
    const server = app.listen(0, () => resolve(server));
  });
}

/** Builds an authenticated `Request` against the given test server, by default as admin. */
export function getRequest(server: Server, url: string, options: RequestOptions = {}): Request {
  const { userName = USER_ADMIN_NAME, method = "GET", params = {}, body } = options;
  const credentials = Buffer.from(`${userName}:${USERS[userName].password}`).toString("base64");

  return new Request(`${getBaseUrl(server)}/${url}?${new URLSearchParams(params)}`, {
    method,
    headers: {
      Authorization: `Basic ${credentials}`,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
}

/** Sends an authenticated request and reads the body: JSON is parsed, anything else is text. */
export async function send(
  server: Server,
  url: string,
  options: RequestOptions = {},
): Promise<TestResponse> {
  const response = await fetch(getRequest(server, url, options));
  const text = await response.text();
  // HEAD responses announce JSON without a body
  const isJson = text && response.headers.get("content-type")?.includes("application/json");
  return {
    status: response.status,
    headers: response.headers,
    body: isJson ? JSON.parse(text) : text,
  };
}

/** Matches an error response, e.g. `expect(response).toMatchObject(apiError(code))`. */
export function apiError(code: ErrorCode, status = 400) {
  return { status, body: { error: { code } } };
}

export interface TestApp {
  server: Server;
  dataSource: DataSource;
  send: (url: string, options?: RequestOptions) => Promise<TestResponse>;
}

/**
 * Registers hooks that start the app on a migrated database in a temporary directory.
 * The fields are set in `beforeAll`, so use them only in hooks and tests.
 */
export function useTestApp(appOptions?: Parameters<typeof getApp>[0]): TestApp {
  let directory: string;
  const testApp = {
    send: (url, options) => send(testApp.server, url, options),
  } as TestApp;

  beforeAll(async () => {
    directory = await mkdtemp(path.join(os.tmpdir(), "test-"));
    testApp.dataSource = await initializeAppDataSource(path.join(directory, "test.db"));
    await testApp.dataSource.runMigrations({ transaction: "all" });
    testApp.server = await listen(getApp(appOptions));
  });

  afterAll(async () => {
    testApp.server.close();
    await closeDatabase();
    await rm(directory, { recursive: true });
  });

  return testApp;
}
