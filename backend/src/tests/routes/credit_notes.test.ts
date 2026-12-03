import { mkdtempSync } from "node:fs";
import { rm } from "node:fs/promises";
import { Server } from "node:http";
import os from "node:os";
import path from "node:path";

import { Express } from "express";
import { DataSource } from "typeorm";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { closeDatabase, initializeAppDataSource } from "@/db";
import { CreditNote } from "@/db/entities/credit_note";
import { ErrorCode } from "@/global/types/backendTypes";
import { getApp } from "@/main";
import { getRequest } from "@/tests/api-utils";
import { getCreditNote } from "@/tests/factories";

describe("credit note routes", () => {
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

  test.each([
    ["null", null],
    ["an empty list", []],
    ["not an array", "invoice-1"],
    ["duplicate IDs", ["invoice-1", "invoice-1"]],
    ["a non-string entry", ["invoice-1", 2]],
    ["an empty entry", ["invoice-1", ""]],
  ])("rejects referenced invoice document IDs that are %s", async (_description, value) => {
    const creditNote = await getCreditNote({}, appDataSource);
    const count = await appDataSource.manager.count(CreditNote);
    const create = await fetch(
      getRequest(server, "api/orders/credit_notes", {
        method: "POST",
        body: {
          order_id: creditNote.order_id,
          status: creditNote.status,
          credit_date: "2024-02-20",
          items: [],
          referenced_invoice_document_ids: value,
        },
      }),
    );
    expect(create.status).toBe(400);
    expect((await create.json()).error.code).toBe(ErrorCode.INVALID_CREDIT_NOTE);
    expect(await appDataSource.manager.count(CreditNote)).toBe(count);

    const update = await fetch(
      getRequest(server, `api/orders/credit_notes/${creditNote.id}`, {
        method: "PATCH",
        body: { referenced_invoice_document_ids: value },
      }),
    );
    expect(update.status).toBe(400);
    expect((await update.json()).error.code).toBe(ErrorCode.INVALID_CREDIT_NOTE);
    const saved = await appDataSource.manager.findOneByOrFail(CreditNote, { id: creditNote.id });
    expect(saved.referenced_invoice_document_ids).toEqual(
      creditNote.referenced_invoice_document_ids,
    );
  });

  test("requires referenced invoice document IDs when creating a credit note", async () => {
    const creditNote = await getCreditNote({}, appDataSource);
    const count = await appDataSource.manager.count(CreditNote);
    const create = await fetch(
      getRequest(server, "api/orders/credit_notes", {
        method: "POST",
        body: {
          order_id: creditNote.order_id,
          status: creditNote.status,
          credit_date: "2024-02-20",
          items: [],
        },
      }),
    );
    expect(create.status).toBe(400);
    expect((await create.json()).error.code).toBe(ErrorCode.INVALID_CREDIT_NOTE);
    expect(await appDataSource.manager.count(CreditNote)).toBe(count);
  });

  test("accepts valid referenced invoice document IDs and allows omitting them on update", async () => {
    const creditNote = await getCreditNote(
      { referenced_invoice_document_ids: ["invoice-1"] },
      appDataSource,
    );
    const create = await fetch(
      getRequest(server, "api/orders/credit_notes", {
        method: "POST",
        body: {
          order_id: creditNote.order_id,
          status: creditNote.status,
          credit_date: "2024-02-20",
          items: [],
          referenced_invoice_document_ids: ["invoice-1"],
        },
      }),
    );
    expect(create.status).toBe(200);
    expect((await create.json()).referenced_invoice_document_ids).toEqual(["invoice-1"]);

    const partialUpdate = await fetch(
      getRequest(server, `api/orders/credit_notes/${creditNote.id}`, {
        method: "PATCH",
        body: { description: "Updated" },
      }),
    );
    expect(partialUpdate.status).toBe(200);
    expect((await partialUpdate.json()).referenced_invoice_document_ids).toEqual(["invoice-1"]);

    const update = await fetch(
      getRequest(server, `api/orders/credit_notes/${creditNote.id}`, {
        method: "PATCH",
        body: { referenced_invoice_document_ids: ["invoice-1", "invoice-2"] },
      }),
    );
    expect(update.status).toBe(200);
    const saved = await appDataSource.manager.findOneByOrFail(CreditNote, { id: creditNote.id });
    expect(saved.referenced_invoice_document_ids).toEqual(["invoice-1", "invoice-2"]);
  });
});
