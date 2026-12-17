import fs from "node:fs";
import { Server } from "node:http";
import path from "node:path";

import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";

import { getApp } from "@/main";
import { getBaseUrl, getRequest, listen } from "@/tests/api-utils";

/** The fail2ban filter that blocks IP addresses after too many rejected logins (see deployment/README.md). */
const FILTER_PATH = path.join(__dirname, "../../../deployment/fail2ban/filter.d/scaffolding.conf");

/**
 * The `failregex` lines of the filter as JavaScript regular expressions.
 * fail2ban replaces `<HOST>` with an IP address pattern that also accepts the `::ffff:` prefix
 * of IPv4 addresses on a dual-stack socket, as Node logs them.
 */
function readFailRegexes(): RegExp[] {
  const lines = fs.readFileSync(FILTER_PATH, "utf8").split("\n");
  const start = lines.findIndex((line) => line.startsWith("failregex"));
  const values = [lines[start].replace(/^failregex\s*=\s*/, "")];
  for (const line of lines.slice(start + 1)) {
    if (!/^\s+\S/.test(line)) break;
    values.push(line.trim());
  }
  return values.map(
    (value) =>
      new RegExp(
        value.replace("<HOST>", "(?:::f{4,6}:)?(?<host>[0-9a-fA-F.:]+)").replaceAll("%%", "%"),
      ),
  );
}

/** The address fail2ban would ban for the log line, or `undefined` if no failregex matches. */
function getBannedHost(line: string): string | undefined {
  // fail2ban matches the failregex on the line without the date found by `datepattern`
  expect(line).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z /);
  const withoutDate = line.replace(/^\S+/, "");
  for (const regex of readFailRegexes()) {
    const host = regex.exec(withoutDate)?.groups?.host;
    if (host !== undefined) return host;
  }
  return undefined;
}

describe("fail2ban filter", () => {
  let server: Server;
  let baseUrl: string;

  beforeAll(async () => {
    server = await listen(getApp({ requestLogging: true }));
    baseUrl = getBaseUrl(server);
  });

  afterAll(() => {
    server.close();
  });

  /** The request log line morgan writes to stdout for the request. */
  async function getRequestLogLine(request: Request): Promise<string> {
    const marker = ` ${new URL(request.url).pathname} `;
    const lines: string[] = [];
    const write = vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
      if (String(chunk).includes(marker)) lines.push(String(chunk).trimEnd());
      return true;
    });
    await (await fetch(request)).text();
    // morgan writes when the response has finished
    await vi.waitFor(() => expect(lines).toHaveLength(1));
    write.mockRestore();
    return lines[0];
  }

  test("matches a rejected login with the address of the client", async () => {
    const line = await getRequestLogLine(
      new Request(`${baseUrl}/fail2ban-wrong-password`, {
        headers: { authorization: `Basic ${btoa("admin:wrong")}` },
      }),
    );
    expect(line).toContain(" 401 ");
    expect(getBannedHost(line)).toMatch(/^(127\.0\.0\.1|::1)$/);
  });

  test("ignores the first request of a browser, which comes without credentials", async () => {
    const line = await getRequestLogLine(new Request(`${baseUrl}/fail2ban-no-credentials`));
    expect(line).toContain(" 401 ");
    expect(getBannedHost(line)).toBeUndefined();
  });

  test("ignores successful logins", async () => {
    const line = await getRequestLogLine(getRequest(server, "fail2ban-valid-login"));
    expect(getBannedHost(line)).toBeUndefined();
  });

  test("ignores the rejection that completes a logout", async () => {
    const request = getRequest(server, "fail2ban-logout");
    request.headers.set("Cookie", "logged_out=1");
    const line = await getRequestLogLine(request);
    expect(line).toContain(" 401 ");
    expect(getBannedHost(line)).toBeUndefined();
  });
});
