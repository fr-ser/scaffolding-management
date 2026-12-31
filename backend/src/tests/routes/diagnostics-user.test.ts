import { beforeAll, describe, expect, test, vi } from "vitest";

import { DIAGNOSTICS_USER } from "@/config";
import { Client } from "@/db/entities/client";
import { Order } from "@/db/entities/order";
import { ErrorCode } from "@/global/types/backendTypes";
import type { Order as OrderData } from "@/global/types/entities";
import { getFileDownloadLink, getFilesInFolder } from "@/services/dropbox";
import { sendMail } from "@/services/email";
import { RequestOptions, apiError, getBaseUrl, useTestApp } from "@/tests/api-utils";
import { getClient, getOrder } from "@/tests/factories";

vi.mock("@/services/email", () => ({ sendMail: vi.fn() }));
vi.mock("@/services/dropbox", () => ({ getFileDownloadLink: vi.fn(), getFilesInFolder: vi.fn() }));
vi.mock("@/helpers/fail2ban", () => ({ getFail2banStatus: vi.fn().mockResolvedValue({}) }));

describe("Diagnostics user", () => {
  const app = useTestApp();
  let client: Client;
  let order: OrderData;
  // configured in .env.development
  const userName = DIAGNOSTICS_USER!.name;

  const request = (url: string, method: string, body?: RequestOptions["body"]) =>
    app.send(url, { userName, method, body });

  beforeAll(async () => {
    client = await app.dataSource.getRepository(Client).save(getClient({ first_name: "Original" }));
    order = await getOrder({ client }, app.dataSource);
  });

  test("signs in only with its own password", async () => {
    const signIn = (password: string) =>
      fetch(`${getBaseUrl(app.server)}/api/users`, {
        headers: {
          Authorization: "Basic " + Buffer.from(`${userName}:${password}`).toString("base64"),
        },
      });

    expect((await signIn(DIAGNOSTICS_USER!.password)).status).toBe(200);
    // not another login's password: locally all logins share one
    expect((await signIn(`${DIAGNOSTICS_USER!.password}-wrong`)).status).toBe(401);
  });

  test("can use the debug tools", async () => {
    for (const url of [
      "api/users",
      "api/logs",
      "api/logs/",
      "api/logs?level=error",
      "api/fail2ban/status",
      "api/database/overview",
      "api/database/last-page-loads",
    ]) {
      expect((await request(url, "GET")).status, url).toBe(200);
    }
    expect((await request("api/logs", "HEAD")).status).toBe(200);
    expect((await request("api/sql", "POST", { sql: "SELECT 1" })).status).toBe(200);
  });

  test("can get the files that MCP does not offer", async () => {
    vi.mocked(getFilesInFolder).mockResolvedValue(["plan.pdf"]);
    vi.mocked(getFileDownloadLink).mockResolvedValue("https://dropbox.example/plan.pdf");
    const attachments = await request(`api/orders/${order.id}/attachments`, "GET");
    expect(attachments).toMatchObject({ status: 200, body: [{ name: "plan.pdf" }] });

    // the request passes the guard and the permission check, so the body validation rejects it
    for (const url of ["api/documents/pdf-download", "api/documents/pdf-download/"]) {
      const response = await request(url, "POST", { not: "a list" });
      expect(response, url).toMatchObject(apiError(ErrorCode.INVALID_PAYLOAD));
    }
  });

  test("cannot read the business data that AI assistants get over MCP", async () => {
    for (const url of [
      "api/clients",
      "API/Clients",
      `api/clients/${client.id}`,
      "api/orders",
      `api/orders/${order.id}`,
      `api/orders/${order.id}/documents`,
      "api/orders/invoices/1",
      "api/orders/offers/1",
      "api/orders/credit_notes/1",
      "api/orders/overdue_notices/1",
      "api/orders/reports/overdue-orders",
      "api/orders/reports/prepared-orders",
      "api/articles",
      "api/documents",
      "api/documents/invoices/1",
    ]) {
      for (const method of ["GET", "HEAD"]) {
        expect((await request(url, method)).status, `${method} ${url}`).toBe(403);
      }
    }
  });

  test("cannot use anything else, such as the web interface or an unknown route", async () => {
    for (const url of ["", "orders", "debug", "api/no-route", "api/oauth/connections"]) {
      expect((await request(url, "GET")).status, url).toBe(403);
    }
  });

  test("cannot change data", async () => {
    const attempts: [string, string, RequestOptions["body"]?][] = [
      ["api/clients", "POST", { ...getClient() }],
      [`api/clients/${client.id}`, "PATCH", { first_name: "Changed" }],
      [`api/clients/${client.id}`, "DELETE"],
      ["api/orders", "POST", { client_id: client.id, title: "New" }],
      [`api/orders/${order.id}`, "PATCH", { title: "Changed" }],
      [`api/orders/${order.id}`, "DELETE"],
      ["api/articles", "POST", { title: "New" }],
      ["api/orders/offers", "POST", { order_id: order.id }],
      [`api/orders/${order.id}/attachments`, "POST"],
      [`api/orders/${order.id}/attachments/file.pdf`, "DELETE"],
      ["api/documents/send-email", "POST"],
      // allowed with another method
      ["api/logs", "DELETE"],
      ["api/users", "POST"],
      // no route and so no permission check: only the global guard answers with 403
      ["api/no-route", "POST"],
    ];
    for (const [url, method, body] of attempts) {
      const response = await request(url, method, body);
      expect(response.status, `${method} ${url}`).toBe(403);
    }

    expect(sendMail).not.toHaveBeenCalled();
    expect(await app.dataSource.getRepository(Client).count()).toBe(1);
    expect(await app.dataSource.getRepository(Order).count()).toBe(1);
    expect(
      (await app.dataSource.getRepository(Client).findOneBy({ id: client.id }))?.first_name,
    ).toBe("Original");
    expect((await app.dataSource.getRepository(Order).findOneBy({ id: order.id }))?.title).toBe(
      order.title,
    );
  });

  test("does not limit the other users", async () => {
    expect((await app.send("api/clients")).status).toBe(200);
    expect((await app.send("api/no-route", { method: "POST" })).status).toBe(404);
  });
});
