import { mkdtempSync } from "node:fs";
import { rm } from "node:fs/promises";
import { Server } from "node:http";
import os from "node:os";
import path from "node:path";

import { Express } from "express";
import { DataSource } from "typeorm";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { closeDatabase, initializeAppDataSource } from "@/db";
import { Client } from "@/db/entities/client";
import { ErrorCode } from "@/global/types/backendTypes";
import { getApp } from "@/main";
import { getRequest } from "@/tests/api-utils";
import { getClient, getOrder } from "@/tests/factories";

describe("Clients routes", () => {
  let app: Express;
  let server: Server;
  let appDataSource: DataSource;
  const temporaryDirectory = mkdtempSync(path.join(os.tmpdir(), "test-"));

  beforeAll(async () => {
    appDataSource = await initializeAppDataSource(path.join(temporaryDirectory, "test.db"));
    await appDataSource.runMigrations({ transaction: "all" });

    app = getApp();
    server = await new Promise((resolve) => {
      const server = app.listen(0, () => resolve(server));
    });
  });

  afterAll(async () => {
    server.close();
    await closeDatabase();
    await rm(temporaryDirectory, { recursive: true });
  });

  test("search for clients", async () => {
    await appDataSource
      .getRepository(Client)
      .save([getClient(), getClient({ first_name: "Test", last_name: "User" })]);

    const fullResponse = await fetch(getRequest(server, "api/clients"));

    expect(fullResponse.status).toBe(200);

    const fullResponseData = await fullResponse.json();
    expect(fullResponseData.data).toHaveLength(2);
    expect(fullResponseData.totalCount).toBe(2);

    // search with a filter
    const filteredResponse = await fetch(
      getRequest(server, "api/clients", { params: { search: "st us" } }),
    );

    expect(filteredResponse.status).toBe(200);

    const filteredResponseData = await filteredResponse.json();
    expect(filteredResponseData.data).toHaveLength(1);
    expect(filteredResponseData.totalCount).toBe(1);
  });

  test("finds clients by last name when the first name is empty", async () => {
    await appDataSource.manager.save(
      Client,
      getClient({ first_name: undefined, last_name: "Zimmermann", company_name: undefined }),
    );

    const response = await fetch(
      getRequest(server, "api/clients", { params: { search: "zimmer" } }),
    );

    expect((await response.json()).totalCount).toBe(1);
  });

  test("cannot delete client with orders", async () => {
    const order = await getOrder({}, appDataSource);
    const clientId = order.client_id;

    const response = await fetch(
      getRequest(server, `api/clients/${clientId}`, { method: "DELETE" }),
    );

    expect(response.status).toBe(400);
    expect((await response.json()).error.code).toBe(ErrorCode.FK_CONSTRAINT_ORDER);
  });

  test("validates reverse-charge VAT ID on creation", async () => {
    for (const body of [{ reverse_vat: true }, { reverse_vat: true, vat_id: null }]) {
      const response = await fetch(getRequest(server, "api/clients", { method: "POST", body }));
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({
        error: { code: ErrorCode.REVERSE_CHARGE_VAT_ID_REQUIRED },
      });
    }

    const response = await fetch(
      getRequest(server, "api/clients", {
        method: "POST",
        body: { first_name: "Test", country: "AT", reverse_vat: true, vat_id: "ATU12345678" },
      }),
    );
    expect(response.status).toBe(200);
  });

  test("accepts a country code for later e-invoice validation", async () => {
    const response = await fetch(
      getRequest(server, "api/clients", {
        method: "POST",
        body: { first_name: "Test", country: "ZZ" },
      }),
    );
    expect(response.status).toBe(200);
    expect((await response.json()).country).toBe("ZZ");
  });

  test("validates the combined client state on partial updates", async () => {
    const client = getClient({ country: "AT", reverse_vat: true, vat_id: "ATU12345678" });
    await appDataSource.manager.save(Client, client);
    const invalidUpdate = await fetch(
      getRequest(server, `api/clients/${client.id}`, {
        method: "PATCH",
        body: { vat_id: null, first_name: "Changed" },
      }),
    );
    expect(invalidUpdate.status).toBe(400);
    expect((await invalidUpdate.json()).error.code).toBe(ErrorCode.REVERSE_CHARGE_VAT_ID_REQUIRED);
    expect(await appDataSource.manager.findOneByOrFail(Client, { id: client.id })).toMatchObject({
      country: "AT",
      reverse_vat: true,
      vat_id: "ATU12345678",
      first_name: client.first_name,
    });

    const response = await fetch(
      getRequest(server, `api/clients/${client.id}`, {
        method: "PATCH",
        body: { reverse_vat: false, vat_id: null },
      }),
    );
    expect(response.status).toBe(200);
    const invalidReactivation = await fetch(
      getRequest(server, `api/clients/${client.id}`, {
        method: "PATCH",
        body: { reverse_vat: true },
      }),
    );
    expect(invalidReactivation.status).toBe(400);
    const validReactivation = await fetch(
      getRequest(server, `api/clients/${client.id}`, {
        method: "PATCH",
        body: { reverse_vat: true, vat_id: "ATU12345678" },
      }),
    );
    expect(validReactivation.status).toBe(200);
  });

  test("cannot update a nonexistent client", async () => {
    const response = await fetch(
      getRequest(server, "api/clients/nonexistent", {
        method: "PATCH",
        body: { first_name: "Test" },
      }),
    );
    expect(response.status).toBe(400);
    expect((await response.json()).error.code).toBe(ErrorCode.ENTITY_NOT_FOUND);
  });

  test("rejects payloads that do not match the client schema", async () => {
    const client = getClient();
    await appDataSource.manager.save(Client, client);
    for (const body of [
      { first_name: 1 },
      { salutation: "Sir" },
      { reverse_vat: "yes" },
      { country: null },
      { unknown_field: "value" },
      { orders: [] },
    ]) {
      const create = await fetch(getRequest(server, "api/clients", { method: "POST", body }));
      expect(create.status).toBe(400);
      expect((await create.json()).error.code).toBe(ErrorCode.INVALID_PAYLOAD);

      const update = await fetch(
        getRequest(server, `api/clients/${client.id}`, { method: "PATCH", body }),
      );
      expect(update.status).toBe(400);
      expect((await update.json()).error.code).toBe(ErrorCode.INVALID_PAYLOAD);
    }
    expect(await appDataSource.manager.findOneByOrFail(Client, { id: client.id })).toMatchObject({
      first_name: client.first_name,
      salutation: client.salutation,
    });
  });

  test("ignores server-managed fields sent back by the frontend", async () => {
    const client = getClient();
    await appDataSource.manager.save(Client, client);
    const stored = await appDataSource.manager.findOneByOrFail(Client, { id: client.id });

    const response = await fetch(
      getRequest(server, `api/clients/${client.id}`, {
        method: "PATCH",
        body: { ...stored, id: "K-other", created_at: 5, first_name: "Changed" },
      }),
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      id: client.id,
      created_at: stored.created_at,
      first_name: "Changed",
    });
    expect(await appDataSource.manager.findOneBy(Client, { id: "K-other" })).toBeNull();
  });

  test("validates the list query", async () => {
    await appDataSource.getRepository(Client).save([getClient(), getClient()]);
    const page = await fetch(getRequest(server, "api/clients", { params: { take: "1" } }));
    expect(page.status).toBe(200);
    expect((await page.json()).data).toHaveLength(1);

    const invalidQueries: Record<string, string>[] = [
      { take: "abc" },
      { skip: "-1" },
      { unknown: "1" },
    ];
    for (const params of invalidQueries) {
      const response = await fetch(getRequest(server, "api/clients", { params }));
      expect(response.status).toBe(400);
      expect((await response.json()).error.code).toBe(ErrorCode.INVALID_PAYLOAD);
    }
  });
});
