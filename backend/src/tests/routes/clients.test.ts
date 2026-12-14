import { describe, expect, test } from "vitest";

import { Client } from "@/db/entities/client";
import { ErrorCode } from "@/global/types/backendTypes";
import { apiError, useTestApp } from "@/tests/api-utils";
import { getClient, getOrder } from "@/tests/factories";

describe("Clients routes", () => {
  const app = useTestApp();

  async function saveClient(override: Partial<Client> = {}) {
    return app.dataSource.manager.save(Client, getClient(override));
  }

  test("search for clients", async () => {
    await saveClient();
    await saveClient({ first_name: "Test", last_name: "User" });

    const all = await app.send("api/clients");
    expect(all).toMatchObject({ status: 200, body: { totalCount: 2 } });
    expect(all.body.data).toHaveLength(2);

    const filtered = await app.send("api/clients", { params: { search: "st us" } });
    expect(filtered).toMatchObject({ status: 200, body: { totalCount: 1 } });
    expect(filtered.body.data).toHaveLength(1);
  });

  test("finds clients by last name when the first name is empty", async () => {
    await saveClient({ first_name: undefined, last_name: "Zimmermann", company_name: undefined });

    const response = await app.send("api/clients", { params: { search: "zimmer" } });

    expect(response.body.totalCount).toBe(1);
  });

  test("cannot delete client with orders", async () => {
    const order = await getOrder({}, app.dataSource);

    const response = await app.send(`api/clients/${order.client_id}`, { method: "DELETE" });

    expect(response).toMatchObject(apiError(ErrorCode.FK_CONSTRAINT_ORDER));
  });

  test("validates reverse-charge VAT ID on creation", async () => {
    for (const body of [{ reverse_vat: true }, { reverse_vat: true, vat_id: null }]) {
      const response = await app.send("api/clients", { method: "POST", body });
      expect(response).toMatchObject(apiError(ErrorCode.REVERSE_CHARGE_VAT_ID_REQUIRED));
    }

    const response = await app.send("api/clients", {
      method: "POST",
      body: { first_name: "Test", country: "AT", reverse_vat: true, vat_id: "ATU12345678" },
    });
    expect(response.status).toBe(200);
  });

  test("accepts a country code for later e-invoice validation", async () => {
    const response = await app.send("api/clients", {
      method: "POST",
      body: { first_name: "Test", country: "ZZ" },
    });
    expect(response).toMatchObject({ status: 200, body: { country: "ZZ" } });
  });

  test("validates the combined client state on partial updates", async () => {
    const client = await saveClient({ country: "AT", reverse_vat: true, vat_id: "ATU12345678" });
    const patch = (body: Record<string, unknown>) =>
      app.send(`api/clients/${client.id}`, { method: "PATCH", body });

    expect(await patch({ vat_id: null, first_name: "Changed" })).toMatchObject(
      apiError(ErrorCode.REVERSE_CHARGE_VAT_ID_REQUIRED),
    );
    expect(await app.dataSource.manager.findOneByOrFail(Client, { id: client.id })).toMatchObject({
      country: "AT",
      reverse_vat: true,
      vat_id: "ATU12345678",
      first_name: client.first_name,
    });

    expect((await patch({ reverse_vat: false, vat_id: null })).status).toBe(200);
    expect((await patch({ reverse_vat: true })).status).toBe(400);
    expect((await patch({ reverse_vat: true, vat_id: "ATU12345678" })).status).toBe(200);
  });

  test("cannot update a nonexistent client", async () => {
    const response = await app.send("api/clients/nonexistent", {
      method: "PATCH",
      body: { first_name: "Test" },
    });
    expect(response).toMatchObject(apiError(ErrorCode.ENTITY_NOT_FOUND));
  });

  test("rejects payloads that do not match the client schema", async () => {
    const client = await saveClient();
    for (const body of [
      { first_name: 1 },
      { salutation: "Sir" },
      { reverse_vat: "yes" },
      { country: null },
      { unknown_field: "value" },
      { orders: [] },
    ]) {
      expect(await app.send("api/clients", { method: "POST", body })).toMatchObject(
        apiError(ErrorCode.INVALID_PAYLOAD),
      );
      expect(await app.send(`api/clients/${client.id}`, { method: "PATCH", body })).toMatchObject(
        apiError(ErrorCode.INVALID_PAYLOAD),
      );
    }
    expect(await app.dataSource.manager.findOneByOrFail(Client, { id: client.id })).toMatchObject({
      first_name: client.first_name,
      salutation: client.salutation,
    });
  });

  test("ignores server-managed fields sent back by the frontend", async () => {
    const client = await saveClient();
    const stored = await app.dataSource.manager.findOneByOrFail(Client, { id: client.id });

    const response = await app.send(`api/clients/${client.id}`, {
      method: "PATCH",
      body: { ...stored, id: "K-other", created_at: 5, first_name: "Changed" },
    });
    expect(response).toMatchObject({
      status: 200,
      body: { id: client.id, created_at: stored.created_at, first_name: "Changed" },
    });
    expect(await app.dataSource.manager.findOneBy(Client, { id: "K-other" })).toBeNull();
  });

  test("validates the list query", async () => {
    await saveClient();
    await saveClient();
    const page = await app.send("api/clients", { params: { take: "1" } });
    expect(page.status).toBe(200);
    expect(page.body.data).toHaveLength(1);

    const invalidQueries: Record<string, string>[] = [
      { take: "abc" },
      { skip: "-1" },
      { unknown: "1" },
    ];
    for (const params of invalidQueries) {
      const response = await app.send("api/clients", { params });
      expect(response).toMatchObject(apiError(ErrorCode.INVALID_PAYLOAD));
    }
  });
});
