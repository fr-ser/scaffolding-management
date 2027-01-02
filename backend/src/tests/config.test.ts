import { describe, expect, test, vi } from "vitest";

import {
  USER_PARTNER_NAME,
  assertDifferentUserNames,
  parseMcpConfig,
  parseOptionalUser,
} from "@/config";

describe("parseOptionalUser", () => {
  const variables = { name: "USER_SYSADMIN_NAME", password: "USER_SYSADMIN_PASSWORD" };

  test("is optional", () => {
    expect(parseOptionalUser({}, variables)).toBeUndefined();
    expect(
      parseOptionalUser({ USER_SYSADMIN_NAME: "", USER_SYSADMIN_PASSWORD: "" }, variables),
    ).toBeUndefined();
  });

  test("returns the configured user", () => {
    expect(
      parseOptionalUser({ USER_SYSADMIN_NAME: "dev", USER_SYSADMIN_PASSWORD: "secret" }, variables),
    ).toEqual({ name: "dev", password: "secret" });
  });

  test("fails if only one of the variables is set", () => {
    expect(() => parseOptionalUser({ USER_SYSADMIN_NAME: "dev" }, variables)).toThrow(
      "USER_SYSADMIN_NAME and USER_SYSADMIN_PASSWORD must be set together",
    );
    expect(() => parseOptionalUser({ USER_SYSADMIN_PASSWORD: "secret" }, variables)).toThrow(
      "USER_SYSADMIN_NAME and USER_SYSADMIN_PASSWORD must be set together",
    );
  });
});

describe("assertDifferentUserNames", () => {
  test("accepts different names and an optional user that is not configured", () => {
    expect(() =>
      assertDifferentUserNames({
        USER_ADMIN_NAME: "admin",
        USER_PARTNER_NAME: "partner",
        USER_SYSADMIN_NAME: undefined,
      }),
    ).not.toThrow();
  });

  test("fails if any two users share a name", () => {
    expect(() =>
      assertDifferentUserNames({
        USER_ADMIN_NAME: "admin",
        USER_PARTNER_NAME: "office",
        USER_EMPLOYEE_NAME: "office",
      }),
    ).toThrow("USER_PARTNER_NAME and USER_EMPLOYEE_NAME must differ");
  });

  test("is checked when the app starts", async () => {
    vi.resetModules();
    vi.stubEnv("USER_EMPLOYEE_NAME", USER_PARTNER_NAME);
    try {
      await expect(vi.importActual("@/config")).rejects.toThrow(
        "USER_PARTNER_NAME and USER_EMPLOYEE_NAME must differ",
      );
    } finally {
      vi.unstubAllEnvs();
    }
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
