import { describe, expect, it } from "vitest";

import { getLogsUrl } from "@/backendClient";

describe("getLogsUrl", () => {
  it("leaves out empty filters", () => {
    expect(getLogsUrl({})).toBe("/api/logs");
    expect(getLogsUrl({ grep: "", exclude: "", ignoreCase: false })).toBe("/api/logs");
    expect(getLogsUrl({ source: "app" })).toBe("/api/logs");
  });

  it("encodes all filters", () => {
    const url = getLogsUrl({
      grep: "Error|POST",
      exclude: "/api/health",
      ignoreCase: true,
      context: 2,
      tail: 500,
    });
    expect(url).toBe(
      "/api/logs?grep=Error%7CPOST&exclude=%2Fapi%2Fhealth&ignoreCase=true&context=2&tail=500",
    );
  });

  it("filters by level", () => {
    expect(getLogsUrl({ level: "error", tail: 100 })).toBe("/api/logs?level=error&tail=100");
    expect(getLogsUrl({ source: "cron", level: "warn" })).toBe("/api/logs?source=cron&level=warn");
  });

  it("selects the cron log", () => {
    expect(getLogsUrl({ source: "cron", tail: 100 }, { download: true })).toBe(
      "/api/logs?source=cron&tail=100&download=true",
    );
  });

  it("keeps zero values and adds the download flag", () => {
    expect(getLogsUrl({ context: 0, tail: 0 }, { download: true })).toBe(
      "/api/logs?context=0&tail=0&download=true",
    );
  });
});
