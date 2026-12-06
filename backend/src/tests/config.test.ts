import { describe, expect, test } from "vitest";

import { parseReadOnlyUser } from "@/config";

describe("parseReadOnlyUser", () => {
  const otherUserNames = ["admin", "partner"];

  test("is optional", () => {
    expect(parseReadOnlyUser({}, otherUserNames)).toBeUndefined();
    expect(
      parseReadOnlyUser({ READONLY_USERNAME: "", READONLY_PASSWORD: "" }, otherUserNames),
    ).toBeUndefined();
  });

  test("returns the configured user", () => {
    expect(
      parseReadOnlyUser({ READONLY_USERNAME: "dev", READONLY_PASSWORD: "secret" }, otherUserNames),
    ).toEqual({ name: "dev", password: "secret" });
  });

  test("fails if only one of the variables is set", () => {
    expect(() => parseReadOnlyUser({ READONLY_USERNAME: "dev" }, otherUserNames)).toThrow(
      "must be set together",
    );
    expect(() => parseReadOnlyUser({ READONLY_PASSWORD: "secret" }, otherUserNames)).toThrow(
      "must be set together",
    );
  });

  test("fails if the name belongs to another user", () => {
    expect(() =>
      parseReadOnlyUser(
        { READONLY_USERNAME: "admin", READONLY_PASSWORD: "secret" },
        otherUserNames,
      ),
    ).toThrow("must differ");
  });
});
