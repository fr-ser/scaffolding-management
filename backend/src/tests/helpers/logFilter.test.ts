import { describe, expect, test } from "vitest";

import { ErrorCode } from "@/global/types/backendTypes";
import { ApiError } from "@/helpers/apiErrors";
import { filterLog } from "@/helpers/logFilter";

const log = [
  "1 start",
  "2 GET /api/clients",
  "3 error: boom",
  "4 POST /api/orders",
  "5 ERROR: bang",
]
  .map((line) => line + "\n")
  .join("");

function lines(text: string) {
  return text.split("\n").filter((line) => line !== "");
}

describe("filterLog", () => {
  test("returns the whole log without a filter", () => {
    expect(filterLog(log)).toBe(log);
    expect(filterLog("")).toBe("");
  });

  test("strips ANSI color codes", () => {
    expect(filterLog("\x1b[32mgreen\x1b[39m \x1b[1;31mred\x1b[0m\n")).toBe("green red\n");
  });

  test("keeps only lines matching grep", () => {
    expect(lines(filterLog(log, { grep: "GET|POST" }))).toEqual([
      "2 GET /api/clients",
      "4 POST /api/orders",
    ]);
  });

  test("drops lines matching exclude", () => {
    expect(lines(filterLog(log, { exclude: "^[135] " }))).toEqual([
      "2 GET /api/clients",
      "4 POST /api/orders",
    ]);
  });

  test("combines grep and exclude", () => {
    expect(lines(filterLog(log, { grep: "/api/", exclude: "orders" }))).toEqual([
      "2 GET /api/clients",
    ]);
  });

  test("matches case-sensitively unless ignoreCase is set", () => {
    expect(lines(filterLog(log, { grep: "error" }))).toEqual(["3 error: boom"]);
    expect(lines(filterLog(log, { grep: "error", ignoreCase: true }))).toEqual([
      "3 error: boom",
      "5 ERROR: bang",
    ]);
    expect(lines(filterLog(log, { exclude: "error", ignoreCase: true }))).toHaveLength(3);
  });

  test("keeps context lines around matches without duplicating overlaps", () => {
    expect(lines(filterLog(log, { grep: "^1 ", context: 1 }))).toEqual([
      "1 start",
      "2 GET /api/clients",
    ]);
    expect(lines(filterLog(log, { grep: "^[24] ", context: 1 }))).toEqual(lines(log));
  });

  test("applies tail after filtering", () => {
    expect(lines(filterLog(log, { grep: "^[1234] ", tail: 2 }))).toEqual([
      "3 error: boom",
      "4 POST /api/orders",
    ]);
    expect(filterLog(log, { tail: 0 })).toBe("");
    expect(lines(filterLog(log, { tail: 100 }))).toHaveLength(5);
  });

  test("rejects an invalid regular expression and names the parameter", () => {
    for (const param of ["grep", "exclude"] as const) {
      let error: unknown;
      try {
        filterLog(log, { [param]: "(" });
      } catch (caught) {
        error = caught;
      }
      expect(error).toBeInstanceOf(ApiError);
      expect((error as ApiError).errorCode).toBe(ErrorCode.INVALID_PAYLOAD);
      expect((error as ApiError).detail).toBe(`Invalid regular expression in '${param}'`);
    }
  });

  test("stops a regular expression that backtracks for too long", () => {
    const slowLog = "a".repeat(50) + "!\n";
    for (const param of ["grep", "exclude"] as const) {
      const start = Date.now();
      expect(() => filterLog(slowLog, { [param]: "(a+)+$" })).toThrow(
        `The regular expression in '${param}' takes too long`,
      );
      expect(Date.now() - start).toBeLessThan(5000);
    }
  });
});
