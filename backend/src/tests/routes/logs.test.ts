import { mkdtempSync } from "node:fs";
import { rm, unlink, writeFile } from "node:fs/promises";
import { Server } from "node:http";
import os from "node:os";
import path from "node:path";

import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";

import { USER_EMPLOYEE_NAME } from "@/config";
import { ErrorCode } from "@/global/types/backendTypes";
import { getApp } from "@/main";
import { getRequest } from "@/tests/api-utils";

const LOG = [
  "\x1b[32m2026-01-01T10:00:00Z\x1b[39m Starting application",
  "2026-01-01T10:00:01Z GET /api/clients 200",
  "2026-01-01T10:00:02Z Error: something failed",
  "2026-01-01T10:00:03Z POST /api/orders 201",
  "2026-01-01T10:00:04Z GET /api/health 200",
].join("\n");

describe("Logs route", () => {
  let server: Server;
  const temporaryDirectory = mkdtempSync(path.join(os.tmpdir(), "logs-test-"));
  const logFilePath = path.join(temporaryDirectory, "app.log");
  const cronLogFilePath = path.join(temporaryDirectory, "cron.log");
  const CRON_LOG = [
    "2026-01-01T04:00:00.000Z Starting backup task",
    "2026-01-01T04:00:05.000Z backup task finished",
  ].join("\n");

  async function getLogs(params: Record<string, string> = {}) {
    const response = await fetch(getRequest(server, "api/logs", { params }));
    return { response, text: await response.text() };
  }

  beforeAll(async () => {
    const app = getApp({ logFilePath, cronLogFilePath });
    server = await new Promise((resolve) => {
      const instance = app.listen(0, () => resolve(instance));
    });
  });

  beforeEach(async () => {
    await writeFile(logFilePath, LOG + "\n");
    await writeFile(cronLogFilePath, CRON_LOG + "\n");
  });

  afterAll(async () => {
    server.close();
    await rm(temporaryDirectory, { recursive: true });
  });

  test("requires a login", async () => {
    const { port } = server.address() as { port: number };
    const response = await fetch(`http://localhost:${port}/api/logs`);
    expect(response.status).toBe(401);
  });

  test("is forbidden for users without the log permission", async () => {
    const response = await fetch(getRequest(server, "api/logs", { userName: USER_EMPLOYEE_NAME }));
    expect(response.status).toBe(403);
  });

  test("rejects a regular expression that takes too long", async () => {
    await writeFile(logFilePath, "a".repeat(50) + "!\n");
    const { response, text } = await getLogs({ grep: "(a+)+$" });
    expect(response.status).toBe(400);
    expect(JSON.parse(text).error).toEqual({
      code: ErrorCode.INVALID_PAYLOAD,
      detail: "The regular expression in 'grep' takes too long",
    });
  });

  test("returns the whole log as plain text without color codes", async () => {
    const { response, text } = await getLogs();
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("text/plain; charset=utf-8");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("content-disposition")).toBeNull();
    expect(text).toBe(LOG.replace("\x1b[32m", "").replace("\x1b[39m", "") + "\n");
  });

  test("filters with grep, exclude, context and tail", async () => {
    expect((await getLogs({ grep: "GET|POST", exclude: "health" })).text).toBe(
      "2026-01-01T10:00:01Z GET /api/clients 200\n2026-01-01T10:00:03Z POST /api/orders 201\n",
    );
    expect((await getLogs({ grep: "Error", context: "1" })).text.split("\n")).toHaveLength(4);
    expect((await getLogs({ tail: "1" })).text).toBe("2026-01-01T10:00:04Z GET /api/health 200\n");
  });

  test("matches case-insensitively only with ignoreCase=true", async () => {
    expect((await getLogs({ grep: "error", ignoreCase: "true" })).text).toBe(
      "2026-01-01T10:00:02Z Error: something failed\n",
    );
    expect((await getLogs({ grep: "error", ignoreCase: "false" })).text).toBe("");
    expect((await getLogs({ grep: "error" })).text).toBe("");
  });

  test("offers the log as a download", async () => {
    const { response } = await getLogs({ download: "true" });
    expect(response.headers.get("content-disposition")).toMatch(
      /^attachment; filename="scaffolding-app-[\dT-]+Z\.log"$/,
    );
  });

  test("serves the cron log with source=cron and the app log with source=app", async () => {
    expect((await getLogs({ source: "cron" })).text).toBe(CRON_LOG + "\n");
    expect((await getLogs({ source: "cron", grep: "finished" })).text).toBe(
      "2026-01-01T04:00:05.000Z backup task finished\n",
    );
    expect((await getLogs({ source: "app", tail: "1" })).text).toBe(
      "2026-01-01T10:00:04Z GET /api/health 200\n",
    );
  });

  test("names the cron log download after its source", async () => {
    const { response } = await getLogs({ source: "cron", download: "true" });
    expect(response.headers.get("content-disposition")).toMatch(
      /^attachment; filename="scaffolding-cron-[\dT-]+Z\.log"$/,
    );
  });

  test("rejects an unknown source", async () => {
    const { response } = await getLogs({ source: "other" });
    expect(response.status).toBe(400);
  });

  test("returns an empty body if there is no cron log file", async () => {
    await unlink(cronLogFilePath);
    const { response, text } = await getLogs({ source: "cron" });
    expect(response.status).toBe(200);
    expect(text).toBe("");
  });

  test("rejects an invalid regular expression", async () => {
    const { response, text } = await getLogs({ exclude: "[" });
    expect(response.status).toBe(400);
    expect(JSON.parse(text)).toEqual({
      error: { code: ErrorCode.INVALID_PAYLOAD, detail: "Invalid regular expression in 'exclude'" },
    });
  });

  test("returns an empty body if there is no log file", async () => {
    await unlink(logFilePath);
    const { response, text } = await getLogs();
    expect(response.status).toBe(200);
    expect(text).toBe("");
  });
});
