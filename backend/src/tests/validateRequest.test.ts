import { Server } from "node:http";

import express from "express";
import { afterAll, beforeAll, expect, test } from "vitest";
import { z } from "zod";

import { ErrorCode } from "@/global/types/backendTypes";
import { apiErrorHandler } from "@/helpers/middleware";
import { validateRequest } from "@/helpers/validateRequest";
import { isoDate, listQuery, optionalText, text } from "@/schemas/common";

let server: Server;
let baseUrl: string;

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.get(
    "/list/:id",
    validateRequest({ query: listQuery, params: z.object({ id: z.coerce.number() }) }),
    (req, res) => {
      res.json({ query: req.query, params: req.params });
    },
  );
  app.post(
    "/body",
    validateRequest({ body: z.strictObject({ title: z.string(), date: isoDate.optional() }) }),
    (req, res) => {
      res.json(req.body);
    },
  );
  app.post(
    "/text",
    validateRequest({
      body: z.strictObject({
        title: text,
        city: optionalText,
        items: z.array(z.strictObject({ unit: optionalText })).optional(),
      }),
    }),
    (req, res) => {
      res.json(req.body);
    },
  );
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

function post(body?: unknown) {
  return fetch(`${baseUrl}/body`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

test("hands converted query and route parameters with defaults to the handler", async () => {
  const defaults = await fetch(`${baseUrl}/list/7`);
  expect(await defaults.json()).toEqual({ query: { skip: 0, take: 100 }, params: { id: 7 } });

  const explicit = await fetch(`${baseUrl}/list/7?skip=5&take=10&search=abc`);
  expect(await explicit.json()).toEqual({
    query: { skip: 5, take: 10, search: "abc" },
    params: { id: 7 },
  });
});

test("rejects invalid query and route parameters", async () => {
  for (const [url, path] of [
    ["/list/7?take=abc", "query.take"],
    ["/list/7?skip=-1", "query.skip"],
    ["/list/7?unknown=1", "query"],
    ["/list/abc", "params.id"],
  ]) {
    const response = await fetch(`${baseUrl}${url}`);
    expect(response.status).toBe(400);
    const { error } = await response.json();
    expect(error.code).toBe(ErrorCode.INVALID_PAYLOAD);
    expect(error.detail).toMatch(new RegExp(`^${path.replace(".", "\\.")}: `));
  }
});

test("rejects bodies that do not match the schema", async () => {
  for (const [body, path] of [
    [undefined, "body.title"],
    [{ title: 1 }, "body.title"],
    [{ title: "Title", unknown: true }, "body"],
  ] as const) {
    const response = await post(body);
    expect(response.status).toBe(400);
    const { error } = await response.json();
    expect(error.code).toBe(ErrorCode.INVALID_PAYLOAD);
    expect(error.detail).toMatch(new RegExp(`^${path.replace(".", "\\.")}: `));
  }
});

test("uses the error code a schema provides", async () => {
  const response = await post({ title: "Title", date: "2023-02-29" });
  expect(response.status).toBe(400);
  expect((await response.json()).error).toEqual({
    code: ErrorCode.INVALID_DATE,
    detail: "body.date: must be a valid date in the format YYYY-MM-DD",
  });
});

test("passes valid bodies on", async () => {
  const response = await post({ title: "Title", date: "2024-02-29" });
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ title: "Title", date: "2024-02-29" });
});

test("rejects blank strings anywhere in the body", async () => {
  for (const [body, path] of [
    [{ title: "" }, "body.title"],
    [{ title: "Title", items: [{ unit: " \n " }] }, "body.items.0.unit"],
  ] as const) {
    const response = await fetch(`${baseUrl}/text`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    expect(response.status).toBe(400);
    expect((await response.json()).error).toEqual({
      code: ErrorCode.BLANK_STRING,
      detail: `${path}: must not be blank`,
    });
  }
});

test("accepts null values and non-blank strings", async () => {
  const response = await fetch(`${baseUrl}/text`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title: " Title ", city: null, items: [{ unit: null }] }),
  });
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ title: " Title ", city: null, items: [{ unit: null }] });
});
