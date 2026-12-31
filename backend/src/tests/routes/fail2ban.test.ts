import { describe, expect, test, vi } from "vitest";

import { DIAGNOSTICS_USER, SYSADMIN_USER, USER_ADMIN_NAME, USER_EMPLOYEE_NAME } from "@/config";
import { Fail2banStatus } from "@/global/types/backendTypes";
import { getFail2banStatus } from "@/helpers/fail2ban";
import { useTestApp } from "@/tests/api-utils";

// fail2ban runs only on the server: the status comes from the mock
vi.mock("@/helpers/fail2ban", () => ({ getFail2banStatus: vi.fn() }));

const STATUS: Fail2banStatus = {
  state: "running",
  jails: [
    {
      name: "sshd",
      status: "Status for the jail: sshd",
      settings: "[sshd]\nmaxretry = 5",
    },
  ],
};

describe("fail2ban status route", () => {
  const app = useTestApp();

  // configured in .env.development
  const getStatus = (userName = SYSADMIN_USER!.name) =>
    app.send("api/fail2ban/status", { userName });

  test("is allowed only for the system administrator and the diagnostics user", async () => {
    vi.mocked(getFail2banStatus).mockResolvedValue(STATUS);
    for (const userName of [SYSADMIN_USER!.name, DIAGNOSTICS_USER!.name]) {
      expect((await getStatus(userName)).status, userName).toBe(200);
    }
    for (const userName of [USER_ADMIN_NAME, USER_EMPLOYEE_NAME]) {
      expect((await getStatus(userName)).status, userName).toBe(403);
    }
  });

  test("returns the status of fail2ban uncached", async () => {
    vi.mocked(getFail2banStatus).mockResolvedValue(STATUS);
    const response = await getStatus();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.body).toEqual(STATUS);
  });
});
