import { describe, expect, it } from "vitest";

import { getLogsUrl } from "@/backendClient";

describe("getLogsUrl", () => {
  it("leaves out empty filters", () => {
    expect(getLogsUrl({})).toBe("/api/logs");
    expect(getLogsUrl({ grep: "", exclude: "", ignoreCase: false })).toBe("/api/logs");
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

  it("keeps zero values and adds the download flag", () => {
    expect(getLogsUrl({ context: 0, tail: 0 }, { download: true })).toBe(
      "/api/logs?context=0&tail=0&download=true",
    );
  });
});
