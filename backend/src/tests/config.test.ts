import { describe, expect, test } from "vitest";

import { parseOptionalUser } from "@/config";

describe("parseOptionalUser", () => {
  const otherUserNames = ["admin", "partner"];
  const variables = { name: "READONLY_USERNAME", password: "READONLY_PASSWORD" };

  test("is optional", () => {
    expect(parseOptionalUser({}, variables, otherUserNames)).toBeUndefined();
    expect(
      parseOptionalUser(
        { READONLY_USERNAME: "", READONLY_PASSWORD: "" },
        variables,
        otherUserNames,
      ),
    ).toBeUndefined();
  });

  test("returns the configured user", () => {
    expect(
      parseOptionalUser(
        { READONLY_USERNAME: "dev", READONLY_PASSWORD: "secret" },
        variables,
        otherUserNames,
      ),
    ).toEqual({ name: "dev", password: "secret" });
  });

  test("fails if only one of the variables is set", () => {
    expect(() =>
      parseOptionalUser({ READONLY_USERNAME: "dev" }, variables, otherUserNames),
    ).toThrow("READONLY_USERNAME and READONLY_PASSWORD must be set together");
    expect(() =>
      parseOptionalUser({ READONLY_PASSWORD: "secret" }, variables, otherUserNames),
    ).toThrow("READONLY_USERNAME and READONLY_PASSWORD must be set together");
  });

  test("fails if the name belongs to another user", () => {
    expect(() =>
      parseOptionalUser(
        { READONLY_USERNAME: "admin", READONLY_PASSWORD: "secret" },
        variables,
        otherUserNames,
      ),
    ).toThrow("READONLY_USERNAME must differ");
  });
});
