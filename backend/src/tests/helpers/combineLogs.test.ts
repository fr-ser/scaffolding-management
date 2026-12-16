import { describe, expect, test } from "vitest";

import { combineLogs } from "@/helpers/combineLogs";
import { getLogLevel } from "@/helpers/logging";

describe("combineLogs", () => {
  test("orders the lines of both logs by time and tags the cron lines", () => {
    const appLog = [
      "2026-01-01T10:00:00.000Z INFO  GET /api/clients 200",
      "2026-01-01T12:00:00.000Z INFO  GET /api/orders 200",
    ].join("\n");
    const cronLog = [
      "2026-01-01T11:00:00.000Z INFO  Starting backup task",
      "2026-01-01T13:00:00.000Z ERROR Error in backup task",
    ].join("\n");

    expect(combineLogs(appLog + "\n", cronLog + "\n")).toBe(
      [
        "2026-01-01T10:00:00.000Z INFO  GET /api/clients 200",
        "2026-01-01T11:00:00.000Z INFO  [cron] Starting backup task",
        "2026-01-01T12:00:00.000Z INFO  GET /api/orders 200",
        "2026-01-01T13:00:00.000Z ERROR [cron] Error in backup task",
        "",
      ].join("\n"),
    );
  });

  test("keeps the level of tagged lines readable", () => {
    const combined = combineLogs("", "2026-01-01T13:00:00.000Z ERROR Error in backup task\n");
    expect(getLogLevel(combined)).toBe("ERROR");
  });

  test("keeps lines without a timestamp after the line before them", () => {
    const appLog = [
      "2026-01-01T10:00:00.000Z INFO  started",
      "output of another program",
      "2026-01-01T12:00:00.000Z INFO  later",
    ].join("\n");
    const cronLog = [
      "npm notice before the first timestamp",
      "2026-01-01T11:00:00.000Z ERROR failed",
      "    at stack trace without timestamp",
    ].join("\n");

    expect(combineLogs(appLog, cronLog).split("\n")).toEqual([
      "[cron] npm notice before the first timestamp",
      "2026-01-01T10:00:00.000Z INFO  started",
      "output of another program",
      "2026-01-01T11:00:00.000Z ERROR [cron] failed",
      "[cron]     at stack trace without timestamp",
      "2026-01-01T12:00:00.000Z INFO  later",
      "",
    ]);
  });

  test("puts the application log first at the same time and removes color codes", () => {
    expect(
      combineLogs(
        "\x1b[32m2026-01-01T10:00:00.000Z\x1b[39m INFO  app\n",
        "2026-01-01T10:00:00.000Z INFO  cron\n",
      ),
    ).toBe("2026-01-01T10:00:00.000Z INFO  app\n2026-01-01T10:00:00.000Z INFO  [cron] cron\n");
  });

  test("returns an empty log for two empty logs", () => {
    expect(combineLogs("", "")).toBe("");
  });
});
