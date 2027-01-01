import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import {
  DIAGNOSTICS_USER,
  SYSADMIN_USER,
  USER_ADMIN_NAME,
  USER_EMPLOYEE_NAME,
  USER_INVOICING_NAME,
  USER_PARTNER_NAME,
} from "@/config";
import { LastPageLoad } from "@/db/entities/last_page_load";
import { ErrorCode, UserPermissions } from "@/global/types/backendTypes";
import { apiError, getRequest, useTestApp } from "@/tests/api-utils";

const DEBUG_PERMISSIONS = [
  UserPermissions.DATABASE_OVERVIEW_VIEW,
  UserPermissions.DATABASE_QUERY,
  UserPermissions.DEBUG_PAGE_VIEW,
  UserPermissions.LOGS_VIEW,
];

describe("Users route", () => {
  const app = useTestApp();

  const getPermissions = async (userName: string) =>
    (await app.send("api/users", { userName })).body.permissions as UserPermissions[];

  test("returns the name of the user", async () => {
    const response = await app.send("api/users", { userName: USER_EMPLOYEE_NAME });
    expect(response.body.name).toBe(USER_EMPLOYEE_NAME);
  });

  test("gives the system administrator every permission", async () => {
    // configured in .env.development
    expect((await getPermissions(SYSADMIN_USER!.name)).sort()).toEqual(
      Object.values(UserPermissions).sort(),
    );
  });

  test("gives the diagnostics user the debug endpoints but neither SQL queries nor the debug page", async () => {
    const permissions = await getPermissions(DIAGNOSTICS_USER!.name);
    expect(permissions).toContain(UserPermissions.LOGS_VIEW);
    expect(permissions).toContain(UserPermissions.DATABASE_OVERVIEW_VIEW);
    expect(permissions).not.toContain(UserPermissions.DATABASE_QUERY);
    expect(permissions).not.toContain(UserPermissions.DEBUG_PAGE_VIEW);
  });

  test("lets the office connect AI assistants, but not the employee and the diagnostics user", async () => {
    for (const userName of [USER_ADMIN_NAME, USER_PARTNER_NAME, USER_INVOICING_NAME]) {
      const permissions = await getPermissions(userName);
      expect(permissions).toContain(UserPermissions.ASSISTANTS_CONNECT);
      expect(permissions).not.toContain(UserPermissions.ASSISTANTS_MANAGE);
    }
    for (const userName of [USER_EMPLOYEE_NAME, DIAGNOSTICS_USER!.name]) {
      const permissions = await getPermissions(userName);
      expect(permissions).not.toContain(UserPermissions.ASSISTANTS_CONNECT);
      expect(permissions).not.toContain(UserPermissions.ASSISTANTS_MANAGE);
    }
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

  const pageLoads = () => app.dataSource.getRepository(LastPageLoad);

  beforeEach(async () => {
    await pageLoads().clear();
  });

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

  test("stores the device as the latest page load of the user", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const request = getRequest(app.server, "api/users/device", {
      method: "POST",
      userName: USER_EMPLOYEE_NAME,
      body: device,
    });
    request.headers.set("User-Agent", iPhoneUserAgent);

    expect((await fetch(request)).status).toBe(204);
    expect(await pageLoads().find()).toEqual([
      {
        user_name: USER_EMPLOYEE_NAME,
        created_at: expect.any(Number),
        updated_at: expect.any(Number),
        device_type: "mobile",
        os: "iOS 26.0",
        browser: "Safari 26.0",
        screen_width: 375,
        screen_height: 667,
        window_width: 375,
        window_height: 548,
        pixel_ratio: 2,
        touch_points: 5,
        user_agent: iPhoneUserAgent,
      },
    ]);
  });

  test("replaces the earlier page load of the same user and keeps the time of the first", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const report = (userName: string, body: typeof device) =>
      app.send("api/users/device", { method: "POST", userName, body });
    await report(USER_EMPLOYEE_NAME, device);
    await report(USER_ADMIN_NAME, device);
    const [firstEmployee, admin] = await pageLoads().find({ order: { updated_at: "ASC" } });

    const desktop = { ...device, screenWidth: 1920, windowWidth: 1903, touchPoints: 0 };
    expect((await report(USER_EMPLOYEE_NAME, desktop)).status).toBe(204);

    const employee = await pageLoads().findOneByOrFail({ user_name: USER_EMPLOYEE_NAME });
    expect(employee).toMatchObject({
      created_at: firstEmployee.created_at,
      screen_width: 1920,
      window_width: 1903,
      touch_points: 0,
    });
    expect(employee.updated_at).toBeGreaterThan(admin.updated_at);
    expect(await pageLoads().findOneByOrFail({ user_name: USER_ADMIN_NAME })).toEqual(admin);
  });

  test("stores no user agent for a request with an empty one", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const request = getRequest(app.server, "api/users/device", {
      method: "POST",
      body: device,
    });
    request.headers.set("User-Agent", "");

    expect((await fetch(request)).status).toBe(204);
    expect(await pageLoads().find()).toEqual([
      expect.objectContaining({ device_type: null, os: null, browser: null, user_agent: null }),
    ]);
  });

  test("does not let the diagnostics user report the device, as it stores data", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const response = await app.send("api/users/device", {
      method: "POST",
      userName: DIAGNOSTICS_USER!.name,
      body: device,
    });
    expect(response.status).toBe(403);
    expect(await pageLoads().count()).toBe(0);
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
