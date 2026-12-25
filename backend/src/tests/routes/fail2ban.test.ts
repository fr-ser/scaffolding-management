import { describe, expect, test, vi } from "vitest";

import { READONLY_USER, SYSADMIN_USER, USER_ADMIN_NAME, USER_EMPLOYEE_NAME } from "@/config";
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
      currently_failed: 2,
      total_failed: 7,
      total_banned: 1,
      banned_ips: ["203.0.113.5"],
      bans: [{ ip: "203.0.113.5", banned_since: 1_797_500_000, banned_until: 1_797_503_600 }],
      config: {
        max_retry: 5,
        find_time: 3600,
        ban_time: 3600,
        ban_time_increment: true,
        max_ban_time: 604800,
        ignored_ips: ["127.0.0.1/8"],
      },
    },
  ],
};

describe("fail2ban status route", () => {
  const app = useTestApp();

  // configured in .env.development
  const getStatus = (userName = SYSADMIN_USER!.name) =>
    app.send("api/fail2ban/status", { userName });

  test("is allowed only for the system administrator and the read-only user", async () => {
    vi.mocked(getFail2banStatus).mockResolvedValue(STATUS);
    for (const userName of [SYSADMIN_USER!.name, READONLY_USER!.name]) {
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
