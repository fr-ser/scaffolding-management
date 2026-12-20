import fs from "node:fs";
import path from "node:path";

import { describe, expect, test } from "vitest";

import {
  Fail2banClient,
  JAIL_ORDER,
  getFail2banStatus,
  parseBans,
  parseJailNames,
} from "@/helpers/fail2ban";

// output of fail2ban-client 1.1.0 (the same in 1.0.2, which runs on the server)
const STATUS = "Status\n|- Number of jail:\t2\n`- Jail list:\tscaffolding, sshd\n";
const SSHD_STATUS = [
  "Status for the jail: sshd",
  "|- Filter",
  "|  |- Currently failed:\t2",
  "|  |- Total failed:\t7",
  "|  `- Journal matches:\t_SYSTEMD_UNIT=sshd.service + _COMM=sshd",
  "`- Actions",
  "   |- Currently banned:\t1",
  "   |- Total banned:\t3",
  "   `- Banned IP list:\t203.0.113.5",
  "",
].join("\n");
const SSHD_BANS = "203.0.113.5 \t2026-12-17 10:20:01 + 7200 = 2026-12-17 12:20:01\n";
const SCAFFOLDING_STATUS = SSHD_STATUS.replace("sshd", "scaffolding")
  .replace("Currently failed:\t2", "Currently failed:\t0")
  .replace("Total failed:\t7", "Total failed:\t1")
  .replace("Total banned:\t3", "Total banned:\t0");
// a jail without bans prints an empty line
const NO_BANS = "\n";

/** fail2ban prints the local time of the server; the expected values follow the time zone of the test. */
function localTime(hours: number, minutes: number, seconds: number) {
  return new Date(2026, 11, 17, hours, minutes, seconds).getTime() / 1000;
}

/** A client that answers like a running fail2ban with the jails above. */
function fakeClient(outputs: Record<string, string>): Fail2banClient {
  return async (args) => {
    const output = outputs[args.join(" ")];
    if (output === undefined) throw new Error(`Unexpected fail2ban-client ${args.join(" ")}`);
    return output;
  };
}

describe("parseJailNames", () => {
  test("reads the jail list", () => {
    expect(parseJailNames(STATUS)).toEqual(["scaffolding", "sshd"]);
  });

  test("returns no jails for an empty list", () => {
    expect(parseJailNames("Status\n|- Number of jail:\t0\n`- Jail list:\t\n")).toEqual([]);
  });

  test("fails on unexpected output", () => {
    expect(() => parseJailNames("something else")).toThrow("Unexpected output");
  });
});

describe("parseBans", () => {
  test("reads the IP addresses with the start and end of their bans", () => {
    const output = [
      "198.51.100.7 \t2026-12-17 10:41:26 + 600 = 2026-12-17 10:51:26",
      "2001:db8::9 \t2026-12-17 10:41:26 + 1200 = 2026-12-17 11:01:26",
      "",
    ].join("\n");
    expect(parseBans(output)).toEqual([
      {
        ip: "198.51.100.7",
        banned_since: localTime(10, 41, 26),
        banned_until: localTime(10, 51, 26),
      },
      {
        ip: "2001:db8::9",
        banned_since: localTime(10, 41, 26),
        banned_until: localTime(11, 1, 26),
      },
    ]);
  });

  test("reads a permanent ban", () => {
    const output = "203.0.113.5 \t2026-12-17 10:20:01 + -1 = 9999-12-31 23:59:59\n";
    expect(parseBans(output)).toEqual([
      { ip: "203.0.113.5", banned_since: localTime(10, 20, 1), banned_until: null },
    ]);
  });

  test("returns no bans for empty output", () => {
    expect(parseBans(NO_BANS)).toEqual([]);
  });

  test("fails on an unexpected line", () => {
    expect(() => parseBans("203.0.113.5")).toThrow("Unexpected ban");
  });
});

describe("getFail2banStatus", () => {
  test("returns the counters and bans of every jail", async () => {
    const client = fakeClient({
      status: STATUS,
      "status sshd": SSHD_STATUS,
      "get sshd banip --with-time": SSHD_BANS,
      "status scaffolding": SCAFFOLDING_STATUS,
      "get scaffolding banip --with-time": NO_BANS,
    });
    expect(await getFail2banStatus(client)).toEqual({
      state: "running",
      jails: [
        { name: "scaffolding", currently_failed: 0, total_failed: 1, total_banned: 0, bans: [] },
        {
          name: "sshd",
          currently_failed: 2,
          total_failed: 7,
          total_banned: 3,
          bans: [
            {
              ip: "203.0.113.5",
              banned_since: localTime(10, 20, 1),
              banned_until: localTime(12, 20, 1),
            },
          ],
        },
      ],
    });
  });

  test("lists the login jails before the scanner jail and unknown jails last", async () => {
    const status =
      "Status\n|- Number of jail:\t4\n`- Jail list:\tnginx, scaffolding, scaffolding-scanner, sshd\n";
    const outputs: Record<string, string> = { status };
    for (const name of ["nginx", "scaffolding", "scaffolding-scanner", "sshd"]) {
      outputs[`status ${name}`] = SCAFFOLDING_STATUS;
      outputs[`get ${name} banip --with-time`] = NO_BANS;
    }
    const result = await getFail2banStatus(fakeClient(outputs));
    expect(result.state === "running" && result.jails.map((jail) => jail.name)).toEqual([
      "scaffolding",
      "sshd",
      "scaffolding-scanner",
      "nginx",
    ]);
  });

  test("orders every jail of jail.local", () => {
    const jailLocal = fs.readFileSync(
      path.join(__dirname, "../../../../deployment/fail2ban/jail.local"),
      "utf8",
    );
    const jails = [...jailLocal.matchAll(/^\[(.+)\]$/gm)]
      .map((section) => section[1])
      .filter((name) => name !== "DEFAULT");
    expect([...jails].sort()).toEqual([...JAIL_ORDER].sort());
  });

  test("reports that fail2ban is not installed", async () => {
    const client: Fail2banClient = () =>
      Promise.reject(Object.assign(new Error("spawn fail2ban-client ENOENT"), { code: "ENOENT" }));
    expect(await getFail2banStatus(client)).toEqual({ state: "not_installed" });
  });

  test("reports why fail2ban does not answer, without the prefix of its log line", async () => {
    const stderr =
      "2026-12-17 09:53:46,143 fail2ban                [2098384]: ERROR   " +
      "Failed to access socket path: /var/run/fail2ban/fail2ban.sock. Is fail2ban running?\n";
    const client: Fail2banClient = () =>
      Promise.reject(Object.assign(new Error("Command failed"), { code: 255, stderr }));
    expect(await getFail2banStatus(client)).toEqual({
      state: "not_running",
      detail: "Failed to access socket path: /var/run/fail2ban/fail2ban.sock. Is fail2ban running?",
    });
  });

  test("reports a client that does not answer in time", async () => {
    const client: Fail2banClient = () =>
      Promise.reject(Object.assign(new Error("Command failed"), { killed: true, stderr: "" }));
    expect(await getFail2banStatus(client)).toEqual({
      state: "not_running",
      detail: "fail2ban-client did not answer within 5 seconds",
    });
  });
});
