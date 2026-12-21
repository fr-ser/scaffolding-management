import { afterEach, describe, expect, test, vi } from "vitest";

import {
  READONLY_USER,
  SYSADMIN_USER,
  USER_ADMIN_NAME,
  USER_EMPLOYEE_NAME,
  USER_INVOICING_NAME,
  USER_PARTNER_NAME,
} from "@/config";
import { ErrorCode, UserPermissions } from "@/global/types/backendTypes";
import { apiError, getRequest, useTestApp } from "@/tests/api-utils";

const DEBUG_PERMISSIONS = [
  UserPermissions.DATABASE_QUERY,
  UserPermissions.DEBUG_PAGE_VIEW,
  UserPermissions.LOGS_VIEW,
];

describe("Users route", () => {
  const app = useTestApp();

  const getPermissions = async (userName: string) =>
    (await app.send("api/users", { userName })).body.permissions as UserPermissions[];

  test("gives the system administrator every permission", async () => {
    // configured in .env.development
    expect((await getPermissions(SYSADMIN_USER!.name)).sort()).toEqual(
      Object.values(UserPermissions).sort(),
    );
  });

  test("gives the read-only user the debug endpoints but not the debug page", async () => {
    const permissions = await getPermissions(READONLY_USER!.name);
    expect(permissions).toContain(UserPermissions.LOGS_VIEW);
    expect(permissions).toContain(UserPermissions.DATABASE_QUERY);
    expect(permissions).not.toContain(UserPermissions.DEBUG_PAGE_VIEW);
  });

  test("gives the business roles no debug permission", async () => {
    for (const userName of [
      USER_ADMIN_NAME,
      USER_PARTNER_NAME,
      USER_INVOICING_NAME,
      USER_EMPLOYEE_NAME,
    ]) {
      const permissions = await getPermissions(userName);
      expect(permissions.filter((permission) => DEBUG_PERMISSIONS.includes(permission))).toEqual(
        [],
      );
    }
  });
});

describe("Device route", () => {
  const app = useTestApp();
  const device = {
    screenWidth: 375,
    screenHeight: 667,
    windowWidth: 375,
    windowHeight: 548,
    pixelRatio: 2,
    touchPoints: 5,
  };
  const iPhoneUserAgent =
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 " +
    "(KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1";

  afterEach(() => {
    vi.restoreAllMocks();
  });

  const deviceLines = (log: { mock: { calls: unknown[][] } }) =>
    log.mock.calls.map(([line]) => String(line)).filter((line) => line.includes("Device of"));

  test("logs the device of the user", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const request = getRequest(app.server, "api/users/device", {
      method: "POST",
      userName: USER_EMPLOYEE_NAME,
      body: device,
    });
    request.headers.set("User-Agent", iPhoneUserAgent);

    expect((await fetch(request)).status).toBe(204);
    expect(deviceLines(log)).toEqual([
      expect.stringMatching(
        new RegExp(
          ` INFO  Device of ${USER_EMPLOYEE_NAME}: mobile, iOS 26.0, Safari 26.0, ` +
            "screen 375x667, window 375x548, pixel ratio 2, touch points 5, " +
            'user agent "Mozilla/5.0 \\(iPhone; ',
        ),
      ),
    ]);
  });

  test("lets the read-only user report the device", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const response = await app.send("api/users/device", {
      method: "POST",
      userName: READONLY_USER!.name,
      body: device,
    });
    expect(response.status).toBe(204);
  });

  test("rejects an invalid device", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    for (const body of [{ ...device, screenWidth: -1 }, { ...device, model: "iPhone" }, {}]) {
      const response = await app.send("api/users/device", { method: "POST", body });
      expect(response, JSON.stringify(body)).toMatchObject(apiError(ErrorCode.INVALID_PAYLOAD));
    }
    expect(deviceLines(log)).toEqual([]);
  });
});
