import { Server } from "node:http";

import express from "express";
import { afterAll, beforeAll, expect, test, vi } from "vitest";

import { ErrorCode } from "@/global/types/backendTypes";
import { ApiError } from "@/helpers/apiErrors";
import * as logging from "@/helpers/logging";
import { apiErrorHandler, rejectBlankStrings } from "@/helpers/middleware";

let server: Server;
let baseUrl: string;

beforeAll(async () => {
  const app = express();
  app.get("/custom", (_, __, next) => {
    next(new ApiError(ErrorCode.INVALID_INVOICE, 400, "The item unit is required."));
  });
  app.get("/default", (_, __, next) => {
    next(new ApiError(ErrorCode.ENTITY_NOT_FOUND, 404));
  });
  app.get("/unexpected", (_, __, next) => {
    next(new Error("Internal detail"));
  });
  app.post("/blank", express.json(), rejectBlankStrings, (_, res) => {
    res.send("OK");
  });
  app.use(apiErrorHandler);
  server = await new Promise((resolve) => {
    const instance = app.listen(0, () => resolve(instance));
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Missing test server address");
  baseUrl = `http://127.0.0.1:${address.port}`;
});

afterAll(() => {
  server.close();
});

test("includes explicitly provided error details", async () => {
  const log = vi.spyOn(logging, "log");
  const response = await fetch(`${baseUrl}/custom`);
  expect(response.status).toBe(400);
  expect(await response.json()).toEqual({
    error: { code: ErrorCode.INVALID_INVOICE, detail: "The item unit is required." },
  });
  expect(log).toHaveBeenCalledWith(
    expect.stringContaining("INVALID_INVOICE - Error: The item unit is required."),
  );
  log.mockRestore();
});

test("omits messages for default and unexpected errors", async () => {
  const expected = [
    { path: "/default", status: 404, code: ErrorCode.ENTITY_NOT_FOUND },
    { path: "/unexpected", status: 500, code: ErrorCode.INTERNAL },
  ];
  for (const { path, status, code } of expected) {
    const response = await fetch(`${baseUrl}${path}`);
    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({ error: { code } });
  }
});

test("rejects blank strings anywhere in the body", async () => {
  const cases = [
    { body: { title: "" }, path: "title" },
    { body: { items: [{ title: "Item", unit: " \n " }] }, path: "items.0.unit" },
  ];
  for (const { body, path } of cases) {
    const response = await fetch(`${baseUrl}/blank`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: { code: ErrorCode.BLANK_STRING, detail: `Field "${path}" must not be blank.` },
    });
  }
});

test("accepts null values and non-blank strings", async () => {
  const response = await fetch(`${baseUrl}/blank`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title: " Title ", city: null, items: [{ amount: 0 }] }),
  });
  expect(response.status).toBe(200);
});
