import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { getLogLevel, logError, logInfo, logWarn } from "@/helpers/logging";

describe("logging", () => {
  let output: string[];

  beforeEach(() => {
    vi.useFakeTimers({ now: new Date("2026-01-01T10:00:00.000Z"), toFake: ["Date"] });
    output = [];
    vi.spyOn(console, "log").mockImplementation((text: string) => output.push(text));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  /** All lines written, as the log file would contain them. */
  function getLines() {
    return output.join("\n").split("\n");
  }

  test("starts each line with the timestamp and the padded level", () => {
    logInfo("Starting application");
    logWarn("Blocked login attempt");
    logError("Backup failed");
    expect(getLines()).toEqual([
      "2026-01-01T10:00:00.000Z INFO  Starting application",
      "2026-01-01T10:00:00.000Z WARN  Blocked login attempt",
      "2026-01-01T10:00:00.000Z ERROR Backup failed",
    ]);
  });

  test("prefixes every line of a multi-line message", () => {
    logInfo("first\nsecond\r\nthird");
    expect(getLines()).toEqual([
      "2026-01-01T10:00:00.000Z INFO  first",
      "2026-01-01T10:00:00.000Z INFO  second",
      "2026-01-01T10:00:00.000Z INFO  third",
    ]);
  });

  test("adds the stack trace, cause and properties of an error with the level on every line", () => {
    const error = Object.assign(new Error("upload failed", { cause: new Error("timeout") }), {
      status: 409,
    });
    logError("Error uploading file", error);

    const lines = getLines();
    expect(lines[0]).toBe("2026-01-01T10:00:00.000Z ERROR Error uploading file");
    expect(lines[1]).toBe("2026-01-01T10:00:00.000Z ERROR Error: upload failed");
    expect(lines.some((line) => /^\S+ ERROR {5}at /.test(line))).toBe(true);
    const text = lines.join("\n");
    expect(text).toContain("status: 409");
    expect(text).toContain("[cause]: Error: timeout");
    expect(lines.every((line) => getLogLevel(line) === "ERROR")).toBe(true);
  });

  test("logs values that are no errors", () => {
    logWarn("Unexpected value", { code: "E_FAIL" });
    expect(getLines()).toEqual([
      "2026-01-01T10:00:00.000Z WARN  Unexpected value",
      "2026-01-01T10:00:00.000Z WARN  { code: 'E_FAIL' }",
    ]);
  });
});

describe("getLogLevel", () => {
  test("reads the level after the timestamp", () => {
    expect(getLogLevel("2026-01-01T10:00:00.000Z INFO  Starting application")).toBe("INFO");
    expect(getLogLevel("2026-01-01T10:00:00.000Z WARN  Blocked")).toBe("WARN");
    expect(getLogLevel("2026-01-01T10:00:00.000Z ERROR Error: boom")).toBe("ERROR");
  });

  test("ignores lines of other formats and levels in the message", () => {
    expect(
      getLogLevel("2026-01-01T10:00:00.000Z Error: written before the levels"),
    ).toBeUndefined();
    expect(getLogLevel("2026-01-01T10:00:00.000Z INFO ERROR without padding")).toBeUndefined();
    expect(getLogLevel("ERROR at the start")).toBeUndefined();
    expect(getLogLevel("    at Object.<anonymous> (index.js:1:1)")).toBeUndefined();
    expect(getLogLevel("")).toBeUndefined();
  });
});
