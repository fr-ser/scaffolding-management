import fs from "node:fs";
import http, { Server } from "node:http";
import { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";

import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";

import { getApp } from "@/main";
import { getBaseUrl, getRequest, listen } from "@/tests/api-utils";

const DEPLOYMENT_FOLDER = path.join(__dirname, "../../../deployment");
const FILTER_FOLDER = path.join(DEPLOYMENT_FOLDER, "fail2ban/filter.d");

/**
 * The `[Definition]` options of a fail2ban filter, with their continuation lines,
 * and the `%(name)s` references to other options and the `%%` escapes resolved like fail2ban does.
 */
function readFilterDefinition(fileName: string): Record<string, string> {
  const options: Record<string, string> = {};
  let current: string | undefined;
  for (const line of fs.readFileSync(path.join(FILTER_FOLDER, fileName), "utf8").split("\n")) {
    const option = /^(\w+)\s*=\s*(.*)$/.exec(line);
    if (option) {
      current = option[1];
      options[current] = option[2];
    } else if (current !== undefined && /^\s+\S/.test(line)) {
      options[current] += `\n${line.trim()}`;
    } else {
      current = undefined;
    }
  }
  const resolve = (value: string): string =>
    value
      .replace(/%\((\w+)\)s/g, (_, name: string) => resolve(options[name]))
      .replaceAll("%%", "%");
  return Object.fromEntries(Object.entries(options).map(([name, value]) => [name, resolve(value)]));
}

/**
 * The `failregex` lines of the filter as JavaScript regular expressions.
 * fail2ban replaces `<HOST>` with an IP address pattern that also accepts the `::ffff:` prefix
 * of IPv4 addresses on a dual-stack socket, as Node logs them.
 */
function readFailRegexes(fileName: string): RegExp[] {
  return readFilterDefinition(fileName)
    .failregex.split("\n")
    .map((value) => new RegExp(value.replace("<HOST>", "(?:::f{4,6}:)?(?<host>[0-9a-fA-F.:]+)")));
}

/** The address fail2ban would ban for the log line with the filter, or `undefined` if no failregex matches. */
function getBannedHost(line: string, fileName = "scaffolding.conf"): string | undefined {
  // fail2ban matches the failregex on the line without the date found by `datepattern`
  expect(line).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z /);
  const withoutDate = line.replace(/^\S+/, "");
  for (const regex of readFailRegexes(fileName)) {
    const host = regex.exec(withoutDate)?.groups?.host;
    if (host !== undefined) return host;
  }
  return undefined;
}

/** The request log line morgan writes to stdout for the request, found by the marker in its URL. */
async function getRequestLogLine(send: () => Promise<unknown>, marker: string): Promise<string> {
  const lines: string[] = [];
  const write = vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
    if (String(chunk).includes(` ${marker} `)) lines.push(String(chunk).trimEnd());
    return true;
  });
  await send();
  // morgan writes when the response has finished
  await vi.waitFor(() => expect(lines).toHaveLength(1));
  write.mockRestore();
  return lines[0];
}

/** The request log line of a `fetch` of the request. */
function getFetchLogLine(request: Request): Promise<string> {
  const url = new URL(request.url);
  return getRequestLogLine(async () => (await fetch(request)).text(), url.pathname + url.search);
}

describe("fail2ban filter of rejected logins", () => {
  let server: Server;
  let baseUrl: string;

  beforeAll(async () => {
    server = await listen(getApp({ requestLogging: true }));
    baseUrl = getBaseUrl(server);
  });

  afterAll(() => {
    server.close();
  });

  test("matches a rejected login with the address of the client", async () => {
    const line = await getFetchLogLine(
      new Request(`${baseUrl}/fail2ban-wrong-password`, {
        headers: { authorization: `Basic ${btoa("admin:wrong")}` },
      }),
    );
    expect(line).toContain(" 401 ");
    expect(getBannedHost(line)).toMatch(/^(127\.0\.0\.1|::1)$/);
  });

  test("ignores the first request of a browser, which comes without credentials", async () => {
    const line = await getFetchLogLine(new Request(`${baseUrl}/fail2ban-no-credentials`));
    expect(line).toContain(" 401 ");
    expect(getBannedHost(line)).toBeUndefined();
  });

  test("ignores successful logins", async () => {
    const line = await getFetchLogLine(getRequest(server, "fail2ban-valid-login"));
    expect(getBannedHost(line)).toBeUndefined();
  });

  test("ignores the rejection that completes a logout", async () => {
    const request = getRequest(server, "fail2ban-logout");
    request.headers.set("Cookie", "logged_out=1");
    const line = await getFetchLogLine(request);
    expect(line).toContain(" 401 ");
    expect(getBannedHost(line)).toBeUndefined();
  });
});

describe("fail2ban filter of vulnerability scanners", () => {
  const FILTER = "scaffolding-scanner.conf";
  let server: Server;
  let redirectingServer: Server;

  beforeAll(async () => {
    server = await listen(getApp({ requestLogging: true }));
    redirectingServer = await listen(getApp({ requestLogging: true, httpsRedirectPort: 8443 }));
  });

  afterAll(() => {
    server.close();
    redirectingServer.close();
  });

  test.each([
    "/wp-login.php",
    "/wp-admin/setup-config",
    "/xmlrpc.php?rsd",
    "/vendor/phpunit/phpunit/src/Util/PHP/eval-stdin.php",
    "/.env",
    "/api/.env",
    "/.git/config",
    "/.aws/credentials",
    "/cgi-bin/luci",
    "/phpMyAdmin/",
    "/HNAP1/",
    "/backup.sql",
    "/default.aspx",
  ])("matches a request without credentials for %s", async (url) => {
    const line = await getFetchLogLine(new Request(`${getBaseUrl(server)}${url}`));
    expect(line).toContain(" 401 ");
    expect(getBannedHost(line, FILTER)).toMatch(/^(127\.0\.0\.1|::1)$/);
  });

  test("matches a request on plain HTTP, which is redirected to HTTPS", async () => {
    const line = await getFetchLogLine(
      new Request(`${getBaseUrl(redirectingServer)}/.git/HEAD`, { redirect: "manual" }),
    );
    expect(line).toContain(" 301 ");
    expect(getBannedHost(line, FILTER)).toMatch(/^(127\.0\.0\.1|::1)$/);
  });

  test("matches a request for an absolute URL, as proxy scanners send", async () => {
    const url = "http://scanner.example/fail2ban-proxy-probe";
    const { port } = server.address() as AddressInfo;
    const line = await getRequestLogLine(
      () =>
        new Promise((resolve, reject) => {
          http
            .get({ host: "localhost", port, path: url }, (res) => res.resume().on("end", resolve))
            .on("error", reject);
        }),
      url,
    );
    expect(getBannedHost(line, FILTER)).toMatch(/^(127\.0\.0\.1|::1)$/);
  });

  test.each([
    "/",
    "/orders/fail2ban-php",
    "/api/clients?search=fail2ban.php",
    "/.well-known/acme-challenge/fail2ban-token",
    "/api/clients",
  ])("ignores a request without credentials for %s", async (url) => {
    const line = await getFetchLogLine(new Request(`${getBaseUrl(server)}${url}`));
    expect(getBannedHost(line, FILTER)).toBeUndefined();
  });

  test("ignores a scanner path requested by a logged in user", async () => {
    const line = await getFetchLogLine(getRequest(server, "wp-login.php"));
    expect(line).toContain(" admin GET /wp-login.php ");
    expect(getBannedHost(line, FILTER)).toBeUndefined();
  });

  test("ignores a rejected login, which the other filter counts", async () => {
    const line = await getFetchLogLine(
      new Request(`${getBaseUrl(server)}/fail2ban-scanner.php`, {
        headers: { authorization: `Basic ${btoa("admin:wrong")}` },
      }),
    );
    expect(getBannedHost(line, FILTER)).toBeUndefined();
    expect(getBannedHost(line)).toMatch(/^(127\.0\.0\.1|::1)$/);
  });
});

describe("log files on the server", () => {
  interface Pm2App {
    error_file: string;
    out_file: string;
    env?: { LOG_FILE_PATH: string };
  }

  /** The app of a PM2 config, with its paths as on the server, where it runs as root. */
  async function readPm2App(fileName: string): Promise<Pm2App> {
    const homedir = vi.spyOn(os, "homedir").mockReturnValue("/root");
    const config = await import(path.join(DEPLOYMENT_FOLDER, fileName));
    homedir.mockRestore();
    const app = config.default.apps[0] as Pm2App;
    const resolve = (file: string) => file.replace(/^~/, "/root");
    return { ...app, error_file: resolve(app.error_file), out_file: resolve(app.out_file) };
  }

  test("fail2ban and logrotate use the files that PM2 writes", async () => {
    const production = await readPm2App("pm2.config.js");
    const uat = await readPm2App("pm2.uat.config.js");
    const appLogs = [production.out_file, uat.out_file];
    expect([production.error_file, uat.error_file]).toEqual(appLogs);
    // /api/logs reads the file that PM2 writes
    expect(production.env?.LOG_FILE_PATH).toBe(production.out_file);

    const jails = fs.readFileSync(path.join(DEPLOYMENT_FOLDER, "fail2ban/jail.local"), "utf8");
    const logPaths = [...jails.matchAll(/^logpath\s*=\s*(.*(?:\n[ \t]+\S+)*)/gm)].map(([, value]) =>
      value.split(/\s+/),
    );
    expect(logPaths).toEqual([appLogs, appLogs]);

    const logrotate = fs.readFileSync(path.join(DEPLOYMENT_FOLDER, "logrotate.conf"), "utf8");
    const rotatedFiles = /^(\/.*) \{$/m.exec(logrotate)?.[1].split(" ");
    expect(rotatedFiles).toEqual(expect.arrayContaining(appLogs));
  });

  test("the log is emptied in place, as fail2ban counts old lines of a rewritten log again", () => {
    const logrotate = fs.readFileSync(path.join(DEPLOYMENT_FOLDER, "logrotate.conf"), "utf8");
    expect(logrotate).toMatch(/^\s*copytruncate$/m);
  });

  test("production logs are outside the app folder, which every deployment replaces", async () => {
    const { out_file: logFile } = await readPm2App("pm2.config.js");
    expect(logFile).not.toMatch(/^\/root\/apps\/scaffolding\//);
  });
});
