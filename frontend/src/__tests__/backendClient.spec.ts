// @vitest-environment node
import axios from "axios";
import { type Server, createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { DocumentKind } from "@/global/types/appTypes";

describe("invoice validation errors", () => {
  let server: Server;
  let getDocumentPdf: typeof import("@/backendClient").getDocumentPdf;
  let getEInvoiceValidationMessage: typeof import("@/helpers/eInvoiceValidation").getEInvoiceValidationMessage;

  beforeAll(async () => {
    server = createServer((request, response) => {
      let body = "";
      request.on("data", (chunk: Buffer) => (body += chunk.toString()));
      request.on("end", () => {
        if (body.includes("valid")) {
          response.writeHead(200, { "Content-Type": "application/pdf" });
          response.end("%PDF-test");
        } else {
          response.writeHead(400, { "Content-Type": "application/json; charset=utf-8" });
          response.end(
            JSON.stringify({
              error: {
                code: "INVALID_INVOICE",
                detail: "Unit of item 1 is required.",
              },
            }),
          );
        }
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const port = (server.address() as AddressInfo).port;
    const client = axios.create({ baseURL: `http://127.0.0.1:${port}` });
    const create = vi.spyOn(axios, "create").mockReturnValueOnce(client);
    ({ getDocumentPdf } = await import("@/backendClient"));
    ({ getEInvoiceValidationMessage } = await import("@/helpers/eInvoiceValidation"));
    create.mockRestore();
  });

  afterAll(() => server.close());

  it("returns PDF bytes and parses JSON errors without decoding blobs", async () => {
    const pdf = await getDocumentPdf([{ kind: DocumentKind.invoice, id: "valid" }]);
    expect(await pdf.text()).toBe("%PDF-test");
    try {
      await getDocumentPdf([{ kind: DocumentKind.invoice, id: "bad" }]);
      throw new Error("Expected an invoice validation error");
    } catch (error) {
      expect(getEInvoiceValidationMessage(error)).toContain("Rechnungsdaten sind unvollständig");
    }
  });

  it("handles JSON errors and ignores unrelated errors", () => {
    const axiosError = (data: unknown) => ({ isAxiosError: true, response: { data } });
    expect(
      getEInvoiceValidationMessage(
        axiosError({ error: { code: "INVALID_INVOICE", detail: "An item is required." } }),
      ),
    ).toContain("Rechnungsdaten sind unvollständig");
    expect(
      getEInvoiceValidationMessage(
        axiosError({ error: { code: "INVALID_DATE", detail: "Invoice date is invalid." } }),
      ),
    ).toContain("Datumsangaben der Rechnung sind unvollständig oder ungültig");
    expect(getEInvoiceValidationMessage(axiosError({ error: { code: "OTHER" } }))).toBeUndefined();
    expect(getEInvoiceValidationMessage(new Error("network error"))).toBeUndefined();
  });

  it("does not log errors while checking their codes", () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    try {
      getEInvoiceValidationMessage({
        isAxiosError: true,
        response: { data: { error: { code: "INVALID_INVOICE" } } },
      });
      getEInvoiceValidationMessage(new Error("network error"));
      expect(log).not.toHaveBeenCalled();
    } finally {
      log.mockRestore();
    }
  });
});
