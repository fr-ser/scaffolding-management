import http from "node:http";

import { describe, expect, test } from "vitest";

import { USER_ADMIN_NAME } from "@/config";
import { getBaseUrl, useTestApp } from "@/tests/api-utils";

const PAGE_LOAD_HEADERS = { "Sec-Fetch-Mode": "navigate" };

describe("Login", () => {
  const app = useTestApp();

  /** Sends a request with `node:http`, as `fetch` sets the `Sec-Fetch-Mode` header itself. */
  function get(path: string, headers: http.OutgoingHttpHeaders) {
    return new Promise<{ status?: number; headers: http.IncomingHttpHeaders; body: string }>(
      (resolve, reject) => {
        http
          .get(`${getBaseUrl(app.server)}${path}`, { headers }, (response) => {
            let body = "";
            response.setEncoding("utf8");
            response.on("data", (chunk) => (body += chunk));
            response.on("end", () =>
              resolve({ status: response.statusCode, headers: response.headers, body }),
            );
          })
          .on("error", reject);
      },
    );
  }

  test("answers a page load without a login with the login prompt and a page", async () => {
    const response = await get("/orders", PAGE_LOAD_HEADERS);
    expect(response.status).toBe(401);
    expect(response.headers["www-authenticate"]).toBe('Basic realm="scaffolding"');
    expect(response.headers["content-type"]).toContain("text/html");
    expect(response.body).toContain("Bitte melden Sie sich an");
  });

  test("answers a page load with a wrong password with the page", async () => {
    const response = await get("/orders", {
      ...PAGE_LOAD_HEADERS,
      Authorization: `Basic ${btoa(`${USER_ADMIN_NAME}:wrong`)}`,
    });
    expect(response.status).toBe(401);
    expect(response.body).toContain("Bitte melden Sie sich an");
  });

  test("answers other requests without a login, e.g. of bots, with an empty body", async () => {
    for (const headers of [{}, { "Sec-Fetch-Mode": "cors" }]) {
      const response = await get("/wp-login.php", headers);
      expect(response.status).toBe(401);
      expect(response.headers["www-authenticate"]).toBe('Basic realm="scaffolding"');
      expect(response.body).toBe("");
    }
  });
});
