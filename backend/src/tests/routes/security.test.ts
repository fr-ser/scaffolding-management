import { Server } from "node:http";

import express from "express";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { USER_ADMIN_NAME } from "@/config";
import { ErrorCode } from "@/global/types/backendTypes";
import { getRequestUser } from "@/helpers/middleware";
import { getApp } from "@/main";
import { apiError, getBaseUrl, getRequest, listen, send } from "@/tests/api-utils";

describe("HTTPS redirect", () => {
  let server: Server;
  let baseUrl: string;

  beforeAll(async () => {
    const app = getApp({ httpsRedirectPort: 8443 });
    server = await listen(app);
    baseUrl = getBaseUrl(server);
  });

  afterAll(() => {
    server.close();
  });

  test("redirects HTTP requests to HTTPS before asking for credentials", async () => {
    const response = await fetch(`${baseUrl}/api/clients?search=a`, { redirect: "manual" });
    expect(response.status).toBe(301);
    expect(response.headers.get("location")).toBe("https://localhost:8443/api/clients?search=a");
  });

  test("keeps the requested IP address as host", async () => {
    const { port } = new URL(baseUrl);
    const response = await fetch(`http://127.0.0.1:${port}/orders`, { redirect: "manual" });
    expect(response.headers.get("location")).toBe("https://127.0.0.1:8443/orders");
  });

  test("redirects authenticated HTTP requests too", async () => {
    const response = await fetch(getRequest(server, "api/clients"), { redirect: "manual" });
    expect(response.status).toBe(301);
  });

  test("keeps the public endpoints on HTTP", async () => {
    const health = await fetch(`${baseUrl}/api/health`, { redirect: "manual" });
    expect(health.status).toBe(200);
    const challenge = await fetch(`${baseUrl}/.well-known/acme-challenge/missing`, {
      redirect: "manual",
    });
    expect(challenge.status).toBe(404);
  });

  test("leaves the redirect off by default", async () => {
    const app = getApp();
    const plainServer: Server = await listen(app);
    const response = await fetch(`${getBaseUrl(plainServer)}/api/clients`, { redirect: "manual" });
    plainServer.close();
    expect(response.status).toBe(401);
  });
});

describe("failed login limiter", () => {
  let server: Server;
  let baseUrl: string;
  const wrongCredentials = { authorization: `Basic ${btoa(`${USER_ADMIN_NAME}:wrong`)}` };

  beforeAll(async () => {
    const app = getApp({ failedLoginLimit: { limit: 3, windowMs: 60_000 } });
    server = await listen(app);
    baseUrl = getBaseUrl(server);
  });

  afterAll(() => {
    server.close();
  });

  test("ignores requests without credentials and successful logins", async () => {
    for (let i = 0; i < 5; i++) {
      expect((await fetch(`${baseUrl}/api/users`)).status).toBe(401);
      expect((await fetch(getRequest(server, "api/users"))).status).toBe(200);
    }
  });

  test("blocks an IP after too many rejected logins, even with correct credentials", async () => {
    for (let i = 0; i < 3; i++) {
      const response = await fetch(`${baseUrl}/api/users`, { headers: wrongCredentials });
      expect(response.status).toBe(401);
    }
    const blocked = await fetch(`${baseUrl}/api/users`, { headers: wrongCredentials });
    expect(blocked.status).toBe(429);
    expect(await blocked.text()).toContain("Zu viele fehlgeschlagene Anmeldungen");
    expect((await fetch(getRequest(server, "api/users"))).status).toBe(429);
    // the public endpoints stay reachable
    expect((await fetch(`${baseUrl}/api/health`)).status).toBe(200);
  });
});

describe("request user in the log", () => {
  function requestWith(authorization?: string, user?: string) {
    return {
      headers: authorization ? { authorization } : {},
      ...(user !== undefined && { auth: { user, password: "" } }),
    } as unknown as express.Request;
  }

  test("logs the authenticated user", () => {
    expect(getRequestUser(requestWith("Basic abc", USER_ADMIN_NAME))).toBe(USER_ADMIN_NAME);
  });

  test("marks rejected credentials", () => {
    expect(getRequestUser(requestWith("Basic abc"))).toBe("invalid-credentials");
  });

  test("marks a wrong password, although the basic auth has set the user", () => {
    const res = { locals: {}, statusCode: 401 } as unknown as express.Response;
    expect(getRequestUser(requestWith("Basic abc", USER_ADMIN_NAME), res)).toBe(
      "invalid-credentials",
    );
  });

  test("logs a dash without credentials", () => {
    expect(getRequestUser(requestWith())).toBe("-");
  });

  test("marks the rejection that completes a logout", () => {
    const res = { locals: { loggedOut: true } } as unknown as express.Response;
    expect(getRequestUser(requestWith("Basic abc"), res)).toBe("logged-out");
  });
});

describe("cross-site request guard", () => {
  let server: Server;

  beforeAll(async () => {
    server = await listen(getApp());
  });

  afterAll(() => {
    server.close();
  });

  function postWithHeaders(headers: Record<string, string>) {
    const request = getRequest(server, "api/clients", { method: "POST", body: {} });
    for (const [name, value] of Object.entries(headers)) request.headers.set(name, value);
    return fetch(request);
  }

  test("blocks a request that another site started", async () => {
    const response = await postWithHeaders({ "Sec-Fetch-Site": "cross-site" });
    expect(response.status).toBe(403);
  });

  test("blocks a request from another origin when the browser sends no Sec-Fetch-Site", async () => {
    const response = await postWithHeaders({ Origin: "https://attacker.example" });
    expect(response.status).toBe(403);
  });

  test("allows requests of the app itself", async () => {
    const sameSite = await postWithHeaders({ "Sec-Fetch-Site": "same-origin" });
    expect(sameSite.status).not.toBe(403);
    const sameOrigin = await postWithHeaders({ Origin: getBaseUrl(server) });
    expect(sameOrigin.status).not.toBe(403);
  });

  test("allows clients that send neither header", async () => {
    const response = await postWithHeaders({});
    expect(response.status).not.toBe(403);
  });

  test("does not restrict reading", async () => {
    const request = getRequest(server, "api/users");
    request.headers.set("Sec-Fetch-Site", "cross-site");
    expect((await fetch(request)).status).toBe(200);
  });
});

describe("request errors", () => {
  let server: Server;

  beforeAll(async () => {
    server = await listen(getApp());
  });

  afterAll(() => {
    server.close();
  });

  function patchWithBody(body: string) {
    const request = getRequest(server, "api/clients/K1", { method: "PATCH" });
    request.headers.set("Content-Type", "application/json");
    return fetch(new Request(request, { body }));
  }

  test("answers invalid JSON with a 400", async () => {
    const response = await patchWithBody("{invalid");
    expect(response.status).toBe(400);
    expect((await response.json()).error.code).toBe(ErrorCode.INVALID_PAYLOAD);
  });

  test("answers a too large body with a 413", async () => {
    const response = await patchWithBody(JSON.stringify({ comment: "a".repeat(6 * 1024 * 1024) }));
    expect(response.status).toBe(413);
    expect((await response.json()).error.code).toBe(ErrorCode.PAYLOAD_TOO_LARGE);
  });

  test("answers an unknown API route with a JSON 404", async () => {
    expect(await send(server, "api/unknown")).toMatchObject(
      apiError(ErrorCode.ROUTE_NOT_FOUND, 404),
    );
  });
});
