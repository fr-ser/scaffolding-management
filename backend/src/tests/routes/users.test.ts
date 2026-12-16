import { describe, expect, test } from "vitest";

import {
  READONLY_USER,
  SYSADMIN_USER,
  USER_ADMIN_NAME,
  USER_EMPLOYEE_NAME,
  USER_INVOICING_NAME,
  USER_PARTNER_NAME,
} from "@/config";
import { UserPermissions } from "@/global/types/backendTypes";
import { useTestApp } from "@/tests/api-utils";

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
