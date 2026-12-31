import { mkdtempSync } from "node:fs";
import { rm, unlink, writeFile } from "node:fs/promises";
import { Server } from "node:http";
import os from "node:os";
import path from "node:path";

import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";

import { DIAGNOSTICS_USER, SYSADMIN_USER, USER_ADMIN_NAME, USER_EMPLOYEE_NAME } from "@/config";
import { ErrorCode } from "@/global/types/backendTypes";
import { getApp } from "@/main";
import { getBaseUrl, listen, send } from "@/tests/api-utils";

const LOG = [
  "\x1b[32m2026-01-01T10:00:00.000Z\x1b[39m INFO  Starting application",
  "2026-01-01T10:00:01.000Z INFO  GET /api/clients 200",
  "2026-01-01T10:00:02.000Z ERROR Error: something failed",
  "2026-01-01T10:00:03.000Z WARN  POST /api/orders 400",
  "2026-01-01T10:00:04.000Z INFO  GET /api/health 200",
].join("\n");

describe("Logs route", () => {
  let server: Server;
  const temporaryDirectory = mkdtempSync(path.join(os.tmpdir(), "logs-test-"));
  const logFilePath = path.join(temporaryDirectory, "app.log");
  const cronLogFilePath = path.join(temporaryDirectory, "cron.log");
  const CRON_LOG = [
    "2026-01-01T04:00:00.000Z INFO  Starting backup task",
    "2026-01-01T04:00:05.000Z INFO  backup task finished",
  ].join("\n");

  // configured in .env.development
  const getLogs = (params: Record<string, string> = {}) =>
    send(server, "api/logs", { params, userName: SYSADMIN_USER!.name });

  beforeAll(async () => {
    server = await listen(getApp({ logFilePath, cronLogFilePath }));
  });

  beforeEach(async () => {
    await writeFile(logFilePath, LOG + "\n");
    // empty unless a test needs it, so that the combined log is the application log
    await writeFile(cronLogFilePath, "");
  });

  afterAll(async () => {
    server.close();
    await rm(temporaryDirectory, { recursive: true });
  });

  test("requires a login", async () => {
    const response = await fetch(`${getBaseUrl(server)}/api/logs`);
    expect(response.status).toBe(401);
  });

  test("is allowed only for the system administrator and the diagnostics user", async () => {
    for (const userName of [SYSADMIN_USER!.name, DIAGNOSTICS_USER!.name]) {
      expect((await send(server, "api/logs", { userName })).status, userName).toBe(200);
    }
    for (const userName of [USER_ADMIN_NAME, USER_EMPLOYEE_NAME]) {
      expect((await send(server, "api/logs", { userName })).status, userName).toBe(403);
    }
  });

  test("rejects a regular expression that takes too long", async () => {
    await writeFile(logFilePath, "a".repeat(50) + "!\n");
    const response = await getLogs({ grep: "(a+)+$" });
    expect(response.status).toBe(400);
    expect(response.body.error).toEqual({
      code: ErrorCode.INVALID_PAYLOAD,
      detail: "The regular expression in 'grep' takes too long",
    });
  });

  test("returns the whole log as plain text without color codes", async () => {
    const response = await getLogs();
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("text/plain; charset=utf-8");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("content-disposition")).toBeNull();
    expect(response.body).toBe(LOG.replace("\x1b[32m", "").replace("\x1b[39m", "") + "\n");
  });

  test("filters with grep, exclude, context and tail", async () => {
    expect((await getLogs({ grep: "GET|POST", exclude: "health" })).body).toBe(
      "2026-01-01T10:00:01.000Z INFO  GET /api/clients 200\n2026-01-01T10:00:03.000Z WARN  POST /api/orders 400\n",
    );
    expect((await getLogs({ grep: "Error", context: "1" })).body.split("\n")).toHaveLength(4);
    expect((await getLogs({ tail: "1" })).body).toBe(
      "2026-01-01T10:00:04.000Z INFO  GET /api/health 200\n",
    );
  });

  test("matches case-insensitively only with ignoreCase=true", async () => {
    expect((await getLogs({ grep: "error", ignoreCase: "true" })).body).toBe(
      "2026-01-01T10:00:02.000Z ERROR Error: something failed\n",
    );
    expect((await getLogs({ grep: "error", ignoreCase: "false" })).body).toBe("");
    expect((await getLogs({ grep: "error" })).body).toBe("");
  });

  test("filters by the minimum level", async () => {
    expect((await getLogs({ level: "error" })).body).toBe(
      "2026-01-01T10:00:02.000Z ERROR Error: something failed\n",
    );
    expect((await getLogs({ level: "warn", grep: "POST" })).body).toBe(
      "2026-01-01T10:00:03.000Z WARN  POST /api/orders 400\n",
    );
    expect((await getLogs({ level: "warn" })).body.split("\n")).toHaveLength(3);
  });

  test("rejects an unknown level", async () => {
    for (const level of ["info", "ERROR", "fatal"]) {
      const response = await getLogs({ level });
      expect(response.status).toBe(400);
    }
  });

  test("offers the log as a download", async () => {
    const response = await getLogs({ download: "true" });
    expect(response.headers.get("content-disposition")).toMatch(
      /^attachment; filename="scaffolding-app-cron-[\dT-]+Z\.log"$/,
    );
  });

  test("combines the application and the cron log by default", async () => {
    await writeFile(cronLogFilePath, CRON_LOG + "\n");
    const lines = (await getLogs()).body.split("\n");
    expect(lines.slice(0, 3)).toEqual([
      "2026-01-01T04:00:00.000Z INFO  [cron] Starting backup task",
      "2026-01-01T04:00:05.000Z INFO  [cron] backup task finished",
      "2026-01-01T10:00:00.000Z INFO  Starting application",
    ]);
    expect(lines).toHaveLength(LOG.split("\n").length + CRON_LOG.split("\n").length + 1);

    expect((await getLogs({ grep: "\\[cron\\]", tail: "1" })).body).toBe(
      "2026-01-01T04:00:05.000Z INFO  [cron] backup task finished\n",
    );
  });

  test("serves the cron log with source=cron and the app log with source=app", async () => {
    await writeFile(cronLogFilePath, CRON_LOG + "\n");
    expect((await getLogs({ source: "cron" })).body).toBe(CRON_LOG + "\n");
    expect((await getLogs({ source: "cron", grep: "finished" })).body).toBe(
      "2026-01-01T04:00:05.000Z INFO  backup task finished\n",
    );
    expect((await getLogs({ source: "app" })).body).toBe(
      LOG.replace("\x1b[32m", "").replace("\x1b[39m", "") + "\n",
    );
  });

  test("names the cron log download after its source", async () => {
    const response = await getLogs({ source: "cron", download: "true" });
    expect(response.headers.get("content-disposition")).toMatch(
      /^attachment; filename="scaffolding-cron-[\dT-]+Z\.log"$/,
    );
  });

  test("rejects an unknown source", async () => {
    const response = await getLogs({ source: "other" });
    expect(response.status).toBe(400);
  });

  test("starts with the lines that logrotate moved to the previous log file", async () => {
    const rotatedLine = "2026-01-01T09:00:00.000Z INFO  before the rotation";
    const rotatedCronLine = "2026-01-01T03:00:00.000Z INFO  cron before the rotation";
    await writeFile(`${logFilePath}.1`, rotatedLine + "\n");
    await writeFile(`${cronLogFilePath}.1`, rotatedCronLine + "\n");
    await writeFile(cronLogFilePath, CRON_LOG + "\n");
    try {
      const appLines = (await getLogs({ source: "app" })).body.split("\n");
      expect(appLines[0]).toBe(rotatedLine);
      expect(appLines[1]).toBe("2026-01-01T10:00:00.000Z INFO  Starting application");
      expect((await getLogs({ source: "cron" })).body).toBe(`${rotatedCronLine}\n${CRON_LOG}\n`);

      // right after the rotation the log itself is empty
      await writeFile(logFilePath, "");
      expect((await getLogs({ source: "app" })).body).toBe(rotatedLine + "\n");
    } finally {
      await unlink(`${logFilePath}.1`);
      await unlink(`${cronLogFilePath}.1`);
    }
  });

  test("starts with the errors that were kept from even older log files", async () => {
    const oldError = "2025-12-01T10:00:00.000Z ERROR an old error";
    const rotatedLine = "2026-01-01T09:00:00.000Z INFO  before the rotation";
    await writeFile(`${logFilePath}.errors`, oldError + "\n");
    await writeFile(`${logFilePath}.1`, rotatedLine + "\n");
    try {
      const lines = (await getLogs({})).body.split("\n");
      expect(lines.slice(0, 2)).toEqual([oldError, rotatedLine]);
      expect((await getLogs({ level: "error" })).body.split("\n")[0]).toBe(oldError);
    } finally {
      await unlink(`${logFilePath}.errors`);
      await unlink(`${logFilePath}.1`);
    }
  });

  test("returns an empty body if there is no cron log file", async () => {
    await unlink(cronLogFilePath);
    const response = await getLogs({ source: "cron" });
    expect(response.status).toBe(200);
    expect(response.body).toBe("");
  });

  test("rejects an invalid regular expression", async () => {
    const response = await getLogs({ exclude: "[" });
    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      error: { code: ErrorCode.INVALID_PAYLOAD, detail: "Invalid regular expression in 'exclude'" },
    });
  });

  test("returns an empty body if there is no log file", async () => {
    await unlink(logFilePath);
    await unlink(cronLogFilePath);
    const response = await getLogs();
    expect(response.status).toBe(200);
    expect(response.body).toBe("");
  });
});
