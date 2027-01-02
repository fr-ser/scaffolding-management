import { afterEach, beforeAll, describe, expect, test, vi } from "vitest";

import { USERS } from "@/authorization";
import { USER_ADMIN_NAME, USER_EMPLOYEE_NAME, USER_INVOICING_NAME } from "@/config";
import { UserPermissions } from "@/global/types/backendTypes";
import { getFilesInFolder } from "@/services/dropbox";
import { useTestApp } from "@/tests/api-utils";
import { getOrder } from "@/tests/factories";

vi.mock("@/services/dropbox", () => ({
  deleteFile: vi.fn(),
  getFileDownloadLink: vi.fn(),
  getFilesInFolder: vi.fn(),
  uploadFile: vi.fn(),
}));

describe("View permissions", () => {
  const app = useTestApp();
  const employee = USERS[USER_EMPLOYEE_NAME];
  const originalPermissions = employee.permissions;
  let orderId: string;
  let clientId: string;

  beforeAll(async () => {
    vi.mocked(getFilesInFolder).mockResolvedValue([]);
    const order = await getOrder({}, app.dataSource);
    orderId = order.id;
    clientId = order.client_id;
  });

  afterEach(() => {
    employee.permissions = originalPermissions;
  });

  const cases = [
    { permission: UserPermissions.CLIENTS_VIEW, getUrl: () => "api/clients" },
    { permission: UserPermissions.CLIENTS_VIEW, getUrl: () => `api/clients/${clientId}` },
    { permission: UserPermissions.ORDERS_VIEW, getUrl: () => "api/orders" },
    { permission: UserPermissions.ORDERS_VIEW, getUrl: () => `api/orders/${orderId}` },
    { permission: UserPermissions.ORDERS_VIEW, getUrl: () => "api/orders/reports/prepared-orders" },
    {
      permission: UserPermissions.ATTACHMENTS_VIEW,
      getUrl: () => `api/orders/${orderId}/attachments`,
    },
  ];

  test.each(cases)("$permission is needed for $getUrl", async ({ permission, getUrl }) => {
    const getStatus = async () =>
      (await app.send(getUrl(), { userName: USER_EMPLOYEE_NAME })).status;

    employee.permissions = [permission];
    expect(await getStatus()).toBe(200);

    employee.permissions = Object.values(UserPermissions).filter((other) => other !== permission);
    expect(await getStatus()).toBe(403);
  });

  test("lets every business role look at clients, orders and attachments", async () => {
    for (const userName of [USER_ADMIN_NAME, USER_INVOICING_NAME, USER_EMPLOYEE_NAME]) {
      for (const { getUrl } of cases) {
        const url = getUrl();
        expect((await app.send(url, { userName })).status, `${userName} ${url}`).toBe(200);
      }
    }
  });
});
