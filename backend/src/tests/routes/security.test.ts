import { Server } from "node:http";
import { AddressInfo } from "node:net";

import express from "express";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { USER_ADMIN_NAME } from "@/config";
import { getRequestUser } from "@/helpers/middleware";
import { getApp } from "@/main";
import { getRequest } from "@/tests/api-utils";

describe("HTTPS redirect", () => {
  let server: Server;
  let baseUrl: string;

  beforeAll(async () => {
    const app = getApp({ httpsRedirectPort: 8443 });
    server = await new Promise((resolve) => {
      const instance = app.listen(0, () => resolve(instance));
    });
    baseUrl = `http://localhost:${(server.address() as AddressInfo).port}`;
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
    const port = (server.address() as AddressInfo).port;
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
    const plainServer: Server = await new Promise((resolve) => {
      const instance = app.listen(0, () => resolve(instance));
    });
    const port = (plainServer.address() as AddressInfo).port;
    const response = await fetch(`http://localhost:${port}/api/clients`, { redirect: "manual" });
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
    server = await new Promise((resolve) => {
      const instance = app.listen(0, () => resolve(instance));
    });
    baseUrl = `http://localhost:${(server.address() as AddressInfo).port}`;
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

  test("logs a dash without credentials", () => {
    expect(getRequestUser(requestWith())).toBe("-");
  });
});
