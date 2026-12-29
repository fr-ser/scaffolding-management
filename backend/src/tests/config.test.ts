import { describe, expect, test } from "vitest";

import { parseMcpConfig, parseOptionalUser } from "@/config";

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

describe("parseMcpConfig", () => {
  const secret = "x".repeat(32);

  test("is off without the public address", () => {
    expect(parseMcpConfig({})).toBeUndefined();
    expect(parseMcpConfig({ MCP_PUBLIC_URL: "", MCP_SECRET: secret })).toBeUndefined();
  });

  test("returns the configured access", () => {
    expect(parseMcpConfig({ MCP_PUBLIC_URL: "https://app.example/", MCP_SECRET: secret })).toEqual({
      publicUrl: "https://app.example",
      secret,
      redirectHosts: ["claude.ai", "claude.com", "chatgpt.com"],
    });
    expect(
      parseMcpConfig({
        MCP_PUBLIC_URL: "http://localhost:5173",
        MCP_SECRET: secret,
        MCP_REDIRECT_HOSTS: "claude.ai, Assistant.example",
      }),
    ).toMatchObject({ redirectHosts: ["claude.ai", "assistant.example"] });
  });

  test.each(["app.example", "http://app.example", "https://app.example/api", "ftp://localhost"])(
    "rejects the address %s",
    (url) => {
      expect(() => parseMcpConfig({ MCP_PUBLIC_URL: url, MCP_SECRET: secret })).toThrow(
        "MCP_PUBLIC_URL must be an https address",
      );
    },
  );

  test("needs a long secret", () => {
    for (const MCP_SECRET of [undefined, "", "short"]) {
      expect(() => parseMcpConfig({ MCP_PUBLIC_URL: "https://app.example", MCP_SECRET })).toThrow(
        "at least 32 characters",
      );
    }
  });
});
