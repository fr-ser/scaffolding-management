import fs from "node:fs";
import path from "node:path";

import { describe, expect, test, vi } from "vitest";

import {
  Fail2banClient,
  JAIL_ORDER,
  MAX_DETAILED_BANS,
  getFail2banStatus,
  parseBannedIps,
  parseBans,
  parseDuration,
  parseJailConfigs,
  parseJailNames,
} from "@/helpers/fail2ban";
import * as logging from "@/helpers/logging";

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
  .replace("Currently banned:\t1", "Currently banned:\t0")
  .replace("203.0.113.5", "")
  .replace("Currently failed:\t2", "Currently failed:\t0")
  .replace("Total failed:\t7", "Total failed:\t1")
  .replace("Total banned:\t3", "Total banned:\t0");

// a part of the output of fail2ban-client -d
const CONFIG = [
  "['set', 'syslogsocket', 'auto']",
  "['add', 'sshd', 'systemd']",
  "['set', 'sshd', 'usedns', 'warn']",
  "['set', 'sshd', 'maxretry', 5]",
  "['set', 'sshd', 'maxmatches', 5]",
  "['set', 'sshd', 'findtime', '1h']",
  "['set', 'sshd', 'bantime', '1h']",
  "['set', 'sshd', 'bantime.increment', True]",
  "['set', 'sshd', 'bantime.maxtime', '1w']",
  "['set', 'sshd', 'ignorecommand', '']",
  "['set', 'sshd', 'addignoreip', '127.0.0.1/8', '::1']",
  "['add', 'scaffolding', 'polling']",
  "['set', 'scaffolding', 'maxretry', 10]",
  "['set', 'scaffolding', 'findtime', '1d 12h']",
  "['set', 'scaffolding', 'bantime', '-1']",
  "['set', 'scaffolding', 'addignoreip']",
  "['start', 'sshd']",
  "",
].join("\n");
const SSHD_CONFIG = {
  max_retry: 5,
  find_time: 3600,
  ban_time: 3600,
  ban_time_increment: true,
  max_ban_time: 604800,
  ignored_ips: ["127.0.0.1/8", "::1"],
};
const SCAFFOLDING_CONFIG = {
  max_retry: 10,
  find_time: 36 * 3600,
  ban_time: null,
  ban_time_increment: false,
  max_ban_time: null,
  ignored_ips: [],
};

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

describe("parseBannedIps", () => {
  test("reads the IP addresses", () => {
    const output = SSHD_STATUS.replace("203.0.113.5", "203.0.113.5 2001:db8::9");
    expect(parseBannedIps(output)).toEqual(["203.0.113.5", "2001:db8::9"]);
  });

  test("returns no addresses for an empty list", () => {
    expect(parseBannedIps(SCAFFOLDING_STATUS)).toEqual([]);
  });

  test("fails on unexpected output", () => {
    expect(() => parseBannedIps("something else")).toThrow('No "Banned IP list"');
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
    // printed if the last ban ended since the status was read
    expect(parseBans("\n")).toEqual([]);
  });

  test("fails on an unexpected line", () => {
    expect(() => parseBans("203.0.113.5")).toThrow("Unexpected ban");
  });
});

describe("parseDuration", () => {
  test.each([
    ["600", 600],
    ["90m", 5400],
    ["1h", 3600],
    ["1d 12h", 129600],
    ["1h30m", 5400],
    ["2 weeks", 1209600],
    ["1mo", 2629800],
    ["-1", null],
  ])("reads %s", (text, seconds) => {
    expect(parseDuration(text)).toBe(seconds);
  });

  test.each(["", "1x", "h", "1h * 2"])("fails on %j", (text) => {
    expect(() => parseDuration(text)).toThrow("Unexpected duration");
  });
});

describe("parseJailConfigs", () => {
  test("reads the configuration of every jail", () => {
    expect(Object.fromEntries(parseJailConfigs(CONFIG))).toEqual({
      sshd: SSHD_CONFIG,
      scaffolding: SCAFFOLDING_CONFIG,
    });
  });

  test("reads an empty longest ban as no limit", () => {
    const output = CONFIG.replace("'bantime.maxtime', '1w'", "'bantime.maxtime', ''");
    expect(parseJailConfigs(output).get("sshd")?.max_ban_time).toBeNull();
  });

  test("fails without a required option", () => {
    const output = CONFIG.replace("['set', 'sshd', 'findtime', '1h']", "");
    expect(() => parseJailConfigs(output)).toThrow('No "findtime" of the jail sshd');
  });
});

describe("getFail2banStatus", () => {
  test("returns the counters, bans and configuration of every jail", async () => {
    const client = fakeClient({
      status: STATUS,
      "-d": CONFIG,
      "status sshd": SSHD_STATUS,
      "get sshd banip --with-time": SSHD_BANS,
      // without bans there is no need to ask for their times
      "status scaffolding": SCAFFOLDING_STATUS,
    });
    expect(await getFail2banStatus(client)).toEqual({
      state: "running",
      jails: [
        {
          name: "scaffolding",
          currently_failed: 0,
          total_failed: 1,
          total_banned: 0,
          banned_ips: [],
          bans: [],
          config: SCAFFOLDING_CONFIG,
        },
        {
          name: "sshd",
          currently_failed: 2,
          total_failed: 7,
          total_banned: 3,
          banned_ips: ["203.0.113.5"],
          bans: [
            {
              ip: "203.0.113.5",
              banned_since: localTime(10, 20, 1),
              banned_until: localTime(12, 20, 1),
            },
          ],
          config: SSHD_CONFIG,
        },
      ],
    });
  });

  test("returns the status without the configuration if it cannot be read", async () => {
    const logWarn = vi.spyOn(logging, "logWarn").mockReturnValue();
    const outputs = { status: STATUS, "status sshd": SCAFFOLDING_STATUS };
    const status = await getFail2banStatus(
      // without output for -d
      fakeClient({ ...outputs, "status scaffolding": SCAFFOLDING_STATUS }),
    );
    expect(status).toMatchObject({
      state: "running",
      jails: [
        { name: "scaffolding", total_failed: 1, config: null },
        { name: "sshd", total_failed: 1, config: null },
      ],
    });
    expect(logWarn).toHaveBeenCalledExactlyOnceWith(
      "The configuration of fail2ban could not be read",
      expect.objectContaining({ message: "Unexpected fail2ban-client -d" }),
    );
    logWarn.mockRestore();
  });

  test("returns only the addresses of a jail with many bans, without asking for the times", async () => {
    const ips = Array.from({ length: MAX_DETAILED_BANS + 1 }, (_, i) => `203.0.113.${i}`);
    const getStatus = (bannedIps: string[]) =>
      getFail2banStatus(
        fakeClient({
          status: "Status\n|- Number of jail:\t1\n`- Jail list:\tsshd\n",
          "-d": CONFIG,
          "status sshd": SSHD_STATUS.replace("203.0.113.5", bannedIps.join(" ")),
          ...(bannedIps.length <= MAX_DETAILED_BANS && {
            "get sshd banip --with-time": bannedIps
              .map((ip) => SSHD_BANS.replace("203.0.113.5", ip))
              .join(""),
          }),
        }),
      );

    expect(await getStatus(ips)).toMatchObject({ jails: [{ banned_ips: ips, bans: null }] });
    const fewer = ips.slice(1);
    expect(await getStatus(fewer)).toMatchObject({
      jails: [{ banned_ips: fewer, bans: fewer.map((ip) => ({ ip })) }],
    });
  });

  test("lists the login jails before the scanner jail and unknown jails last", async () => {
    const status =
      "Status\n|- Number of jail:\t4\n`- Jail list:\tnginx, scaffolding, scaffolding-scanner, sshd\n";
    const outputs: Record<string, string> = { status, "-d": CONFIG };
    for (const name of ["nginx", "scaffolding", "scaffolding-scanner", "sshd"]) {
      outputs[`status ${name}`] = SCAFFOLDING_STATUS;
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
