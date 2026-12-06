import { mkdtempSync } from "node:fs";
import { rm } from "node:fs/promises";
import { Server } from "node:http";
import { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";

import express from "express";
import basicAuth from "express-basic-auth";
import { DataSource } from "typeorm";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";

import { USERS, readOnlyGuard } from "@/authorization";
import { READONLY_USER, USER_ADMIN_NAME, USER_ADMIN_PASSWORD } from "@/config";
import { closeDatabase, initializeAppDataSource } from "@/db";
import { Client } from "@/db/entities/client";
import { Order } from "@/db/entities/order";
import { ErrorCode } from "@/global/types/backendTypes";
import type { Order as OrderData } from "@/global/types/entities";
import { getApp } from "@/main";
import { sendMail } from "@/services/email";
import { getRequest } from "@/tests/api-utils";
import { getClient, getOrder } from "@/tests/factories";

vi.mock("@/services/email", () => ({ sendMail: vi.fn() }));

describe("Read-only user", () => {
  let server: Server;
  let dataSource: DataSource;
  let client: Client;
  let order: OrderData;
  const temporaryDirectory = mkdtempSync(path.join(os.tmpdir(), "read-only-test-"));
  // configured in .env.development
  const userName = READONLY_USER!.name;

  function request(url: string, method: string, body?: Record<string, unknown> | unknown[]) {
    return fetch(getRequest(server, url, { userName, method, body }));
  }

  beforeAll(async () => {
    dataSource = await initializeAppDataSource(path.join(temporaryDirectory, "test.db"));
    await dataSource.runMigrations({ transaction: "all" });
    client = await dataSource.getRepository(Client).save(getClient({ first_name: "Original" }));
    order = await getOrder({ client }, dataSource);

    const app = getApp();
    server = await new Promise((resolve) => {
      const instance = app.listen(0, () => resolve(instance));
    });
  });

  afterAll(async () => {
    server.close();
    await closeDatabase();
    await rm(temporaryDirectory, { recursive: true });
  });

  test("signs in only with its own password", async () => {
    const port = (server.address() as AddressInfo).port;
    const signIn = (password: string) =>
      fetch(`http://localhost:${port}/api/users`, {
        headers: {
          Authorization: "Basic " + Buffer.from(`${userName}:${password}`).toString("base64"),
        },
      });

    expect((await signIn(READONLY_USER!.password)).status).toBe(200);
    expect((await signIn(USER_ADMIN_PASSWORD)).status).toBe(401);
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
    const attempts: [string, string, (Record<string, unknown> | unknown[])?][] = [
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
    expect(await dataSource.getRepository(Client).count()).toBe(1);
    expect(await dataSource.getRepository(Order).count()).toBe(1);
    expect((await dataSource.getRepository(Client).findOneBy({ id: client.id }))?.first_name).toBe(
      "Original",
    );
    expect((await dataSource.getRepository(Order).findOneBy({ id: order.id }))?.title).toBe(
      order.title,
    );
  });

  test("can use endpoints that only read data with another method than GET", async () => {
    // the guard lets the request through, so the body validation rejects it
    for (const url of ["api/documents/pdf-download", "api/documents/pdf-download/"]) {
      const response = await request(url, "POST", { not: "a list" });
      expect(response.status, url).toBe(400);
      expect((await response.json()).error.code).toBe(ErrorCode.INVALID_PAYLOAD);
    }
  });

  test("the guard blocks writes even on routes without a permission check", async () => {
    const app = express();
    app.use(
      basicAuth({
        users: {
          [userName]: READONLY_USER!.password,
          ...{ [USER_ADMIN_NAME]: USER_ADMIN_PASSWORD },
        },
      }),
    );
    app.use(readOnlyGuard);
    app.all("/api/write", (_, res) => res.send("written"));
    const guardedServer: Server = await new Promise((resolve) => {
      const instance = app.listen(0, () => resolve(instance));
    });

    try {
      for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
        const response = await fetch(getRequest(guardedServer, "api/write", { userName, method }));
        expect(response.status, method).toBe(403);
        const adminResponse = await fetch(
          getRequest(guardedServer, "api/write", { userName: USER_ADMIN_NAME, method }),
        );
        expect(adminResponse.status, method).toBe(200);
      }
      expect(
        (await fetch(getRequest(guardedServer, "api/write", { userName, method: "GET" }))).status,
      ).toBe(200);
      expect(USERS[userName].readOnly).toBe(true);
    } finally {
      guardedServer.close();
    }
  });
});
