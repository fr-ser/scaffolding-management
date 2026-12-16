import { Server } from "node:http";

import express from "express";
import basicAuth from "express-basic-auth";
import { beforeAll, describe, expect, test, vi } from "vitest";

import { USERS, readOnlyGuard } from "@/authorization";
import { READONLY_USER, USER_ADMIN_NAME, USER_ADMIN_PASSWORD } from "@/config";
import { Client } from "@/db/entities/client";
import { Order } from "@/db/entities/order";
import { ErrorCode } from "@/global/types/backendTypes";
import type { Order as OrderData } from "@/global/types/entities";
import { sendMail } from "@/services/email";
import { RequestOptions, apiError, getBaseUrl, listen, send, useTestApp } from "@/tests/api-utils";
import { getClient, getOrder } from "@/tests/factories";

vi.mock("@/services/email", () => ({ sendMail: vi.fn() }));

describe("Read-only user", () => {
  const app = useTestApp();
  let client: Client;
  let order: OrderData;
  // configured in .env.development
  const userName = READONLY_USER!.name;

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

    expect((await signIn(READONLY_USER!.password)).status).toBe(200);
    // not another login's password: locally all logins share one
    expect((await signIn(`${READONLY_USER!.password}-wrong`)).status).toBe(401);
  });

  test("can read data", async () => {
    for (const url of [
      "api/users",
      "api/clients",
      `api/clients/${client.id}`,
      "api/orders",
      `api/orders/${order.id}`,
      "api/articles",
      "api/documents",
      "api/orders/reports/overdue-orders",
      "api/logs",
    ]) {
      const response = await request(url, "GET");
      expect(response.status, url).toBe(200);
    }
    expect((await request("api/clients", "HEAD")).status).toBe(200);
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

  test("can use endpoints that only read data with another method than GET", async () => {
    // the guard lets the request through, so the body validation rejects it
    for (const url of ["api/documents/pdf-download", "api/documents/pdf-download/"]) {
      const response = await request(url, "POST", { not: "a list" });
      expect(response, url).toMatchObject(apiError(ErrorCode.INVALID_PAYLOAD));
    }
  });

  test("the guard blocks writes even on routes without a permission check", async () => {
    const guardedApp = express();
    guardedApp.use(
      basicAuth({
        users: {
          [userName]: READONLY_USER!.password,
          ...{ [USER_ADMIN_NAME]: USER_ADMIN_PASSWORD },
        },
      }),
    );
    guardedApp.use(readOnlyGuard);
    guardedApp.all("/api/write", (_, res) => res.send("written"));
    const guardedServer: Server = await listen(guardedApp);

    try {
      for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
        const response = await send(guardedServer, "api/write", { userName, method });
        expect(response.status, method).toBe(403);
        const adminResponse = await send(guardedServer, "api/write", {
          userName: USER_ADMIN_NAME,
          method,
        });
        expect(adminResponse.status, method).toBe(200);
      }
      expect((await send(guardedServer, "api/write", { userName })).status).toBe(200);
      expect(USERS[userName].readOnly).toBe(true);
    } finally {
      guardedServer.close();
    }
  });
});
