import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import {
  Fail2banClient,
  JAIL_ORDER,
  MAX_DETAILED_BANS,
  getFail2banStatus,
} from "@/helpers/fail2ban";
import * as logging from "@/helpers/logging";

/** The output of fail2ban-client 1.0.2 for a jail with these bans, without the whitespace at its end. */
function jailStatus(name: string, bannedIps: string[]): string {
  return [
    `Status for the jail: ${name}`,
    "|- Filter",
    "|  |- Currently failed:\t2",
    "|  |- Total failed:\t7",
    "|  `- Journal matches:\t_SYSTEMD_UNIT=sshd.service + _COMM=sshd",
    "`- Actions",
    `   |- Currently banned:\t${bannedIps.length}`,
    "   |- Total banned:\t12",
    `   \`- Banned IP list:\t${bannedIps.join(" ")}`,
  ]
    .join("\n")
    .trimEnd();
}

function jailList(names: string[]): string {
  return `Status\n|- Number of jail:\t${names.length}\n\`- Jail list:\t${names.join(", ")}\n`;
}

/** The outputs of the client for jails without bans. */
function outputsWithoutBans(names: string[]): Record<string, string> {
  return {
    status: jailList(names),
    ...Object.fromEntries(names.map((name) => [`status ${name}`, jailStatus(name, [])])),
  };
}

/** A client that answers with these outputs like a running fail2ban. */
function fakeClient(outputs: Record<string, string>): Fail2banClient {
  return async (args) => {
    const output = outputs[args.join(" ")];
    if (output === undefined) throw new Error(`Unexpected fail2ban-client ${args.join(" ")}`);
    return output;
  };
}

describe("getFail2banStatus", () => {
  /** Like /etc/fail2ban. */
  let folder: string;

  beforeEach(() => {
    folder = fs.mkdtempSync(path.join(os.tmpdir(), "fail2ban-"));
    fs.mkdirSync(path.join(folder, "jail.d"));
    fs.writeFileSync(
      path.join(folder, "jail.local"),
      [
        "# a comment",
        "[DEFAULT]",
        "bantime  = 1h",
        "",
        "# about SSH",
        "[sshd]",
        "maxretry = 5",
        "[scaffolding]",
        "# about the log",
        "logpath  = /logs/app.log",
        "           /logs/other.log",
        "port     = 0:65535",
        "",
      ].join("\n"),
    );
  });

  afterEach(() => {
    fs.rmSync(folder, { recursive: true });
    vi.restoreAllMocks();
  });

  async function getJails(outputs: Record<string, string>) {
    const result = await getFail2banStatus(fakeClient(outputs), folder);
    if (result.state !== "running") throw new Error(`State ${result.state}`);
    return result.jails;
  }

  test("returns the output of fail2ban for every jail", async () => {
    const sshd = jailStatus("sshd", ["203.0.113.5"]);
    const banTimes = "203.0.113.5 \t2026-12-17 10:20:01 + 7200 = 2026-12-17 12:20:01";
    const app = jailStatus("scaffolding", []);
    const jails = await getJails({
      status: jailList(["scaffolding", "sshd"]),
      "status scaffolding": `${app}\n`,
      "status sshd": `${sshd}\n`,
      "get sshd banip --with-time": `${banTimes}\n`,
    });
    expect(jails).toMatchObject([
      { name: "scaffolding", status: app },
      { name: "sshd", status: `${sshd}\n\n${banTimes}` },
    ]);
  });

  test("returns the times of the bans only if there are few", async () => {
    const ips = Array.from({ length: MAX_DETAILED_BANS + 1 }, (_, i) => `203.0.113.${i}`);
    const getStatus = async (bannedIps: string[]) => {
      const [jail] = await getJails({
        status: jailList(["sshd"]),
        "status sshd": jailStatus("sshd", bannedIps),
        "get sshd banip --with-time": "times",
      });
      return jail.status;
    };
    expect(await getStatus(ips)).toBe(jailStatus("sshd", ips));
    const fewer = ips.slice(1);
    expect(await getStatus(fewer)).toBe(`${jailStatus("sshd", fewer)}\n\ntimes`);
  });

  test("returns the default settings and those of the jail, without comments", async () => {
    // like the file with the ports, which only exists on the server
    fs.writeFileSync(
      path.join(folder, "jail.d/scaffolding-ports.local"),
      "[scaffolding]\nport = 8080\n",
    );
    // from the fail2ban package
    fs.writeFileSync(path.join(folder, "jail.d/defaults-debian.conf"), "[sshd]\nenabled = true\n");
    const jails = await getJails(outputsWithoutBans(["scaffolding", "sshd", "nginx"]));
    expect(jails.map((jail) => jail.settings)).toEqual([
      [
        "[DEFAULT]",
        "bantime  = 1h",
        "",
        "[scaffolding]",
        "logpath  = /logs/app.log",
        "           /logs/other.log",
        "port     = 0:65535",
        "port = 8080",
      ].join("\n"),
      "[DEFAULT]\nbantime  = 1h\n\n[sshd]\nmaxretry = 5",
      "[DEFAULT]\nbantime  = 1h",
    ]);
  });

  test("returns the status without the settings if they cannot be read", async () => {
    const logWarn = vi.spyOn(logging, "logWarn").mockReturnValue();
    fs.rmSync(path.join(folder, "jail.local"));
    expect(await getJails(outputsWithoutBans(["sshd"]))).toEqual([
      { name: "sshd", status: jailStatus("sshd", []), settings: null },
    ]);
    expect(logWarn).toHaveBeenCalledExactlyOnceWith(
      "The configuration of fail2ban could not be read",
      expect.objectContaining({ code: "ENOENT" }),
    );
  });

  test("returns no jails if there are none", async () => {
    expect(await getJails(outputsWithoutBans([]))).toEqual([]);
  });

  test("fails on an unexpected list of jails", async () => {
    await expect(getJails({ status: "something else" })).rejects.toThrow("Unexpected output");
  });

  test("lists the login jails before the scanner jail and unknown jails last", async () => {
    const jails = await getJails(
      outputsWithoutBans(["nginx", "scaffolding", "scaffolding-scanner", "sshd"]),
    );
    expect(jails.map((jail) => jail.name)).toEqual([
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
