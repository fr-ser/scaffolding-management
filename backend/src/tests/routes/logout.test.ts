import { describe, expect, test } from "vitest";

import { READONLY_USER, USER_EMPLOYEE_NAME } from "@/config";
import { getRequest, useTestApp } from "@/tests/api-utils";

const LOGGED_OUT_COOKIE = "logged_out=1";

describe("Logout", () => {
  // a limit of one: a single rejection counted as a failed login would block the next login
  const app = useTestApp({ failedLoginLimit: { limit: 1, windowMs: 60_000 } });

  /** An authenticated request, as admin, with the cookie the logout sets. */
  function fetchWithLoggedOutCookie(url: string) {
    const request = getRequest(app.server, url);
    request.headers.set("Cookie", `other=value; ${LOGGED_OUT_COOKIE}`);
    return fetch(request);
  }

  test("sets a session cookie that only the server can read", async () => {
    const response = await app.send("api/users/logout", {
      method: "POST",
      userName: USER_EMPLOYEE_NAME,
    });
    expect(response.status).toBe(204);
    const cookie = response.headers.get("set-cookie")!;
    expect(cookie).toMatch(/^logged_out=1;/);
    expect(cookie).toContain("Path=/");
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Strict");
    expect(cookie).not.toMatch(/Expires|Max-Age/i);
  });

  test("rejects the next page load once, even with valid credentials", async () => {
    const rejected = await fetchWithLoggedOutCookie("orders");
    expect(rejected.status).toBe(401);
    expect(rejected.headers.get("www-authenticate")).toBe('Basic realm="scaffolding"');
    expect(await rejected.text()).toContain("Sie wurden abgemeldet");
    // the cookie is removed, so the login asked for afterwards is accepted
    expect(rejected.headers.get("set-cookie")).toMatch(/^logged_out=;.*Expires=Thu, 01 Jan 1970/);

    // the browser sends no cookie any more
    expect((await fetch(getRequest(app.server, "api/users"))).status).toBe(200);
  });

  test("lets the API requests of the page pass", async () => {
    expect((await fetchWithLoggedOutCookie("api/users")).status).toBe(200);
  });

  test("counts no failed login", async () => {
    for (let i = 0; i < 3; i++) {
      expect((await fetchWithLoggedOutCookie("")).status).toBe(401);
    }
    expect((await fetch(getRequest(app.server, "api/users"))).status).toBe(200);
  });

  test("is not needed by the read-only API user", async () => {
    const response = await app.send("api/users/logout", {
      method: "POST",
      userName: READONLY_USER!.name,
    });
    expect(response.status).toBe(403);
  });
});
