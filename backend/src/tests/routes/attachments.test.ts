import { existsSync } from "node:fs";

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { ErrorCode } from "@/global/types/backendTypes";
import * as logging from "@/helpers/logging";
import { getFileDownloadLink, getFilesInFolder, uploadFile } from "@/services/dropbox";
import { getRequest, useTestApp } from "@/tests/api-utils";

vi.mock("@/services/dropbox", () => ({
  deleteFile: vi.fn(),
  getFileDownloadLink: vi.fn(),
  getFilesInFolder: vi.fn(),
  uploadFile: vi.fn(),
}));

describe("attachments", () => {
  const app = useTestApp();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getFilesInFolder).mockResolvedValue(["plan.pdf"]);
    vi.mocked(getFileDownloadLink).mockImplementation(async (path) => `https://dropbox${path}`);
    vi.mocked(uploadFile).mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  function upload(fieldName: string) {
    const form = new FormData();
    form.append(fieldName, new Blob(["content"]), "plan.pdf");
    const request = getRequest(app.server, "api/orders/A1/attachments", { method: "POST" });
    return fetch(new Request(request, { body: form }));
  }

  test("lists the files of the order with their links", async () => {
    const response = await app.send("api/orders/A1/attachments");
    expect(response.status).toBe(200);
    expect(response.body).toEqual([
      { name: "plan.pdf", link: "https://dropbox/v3/attachments/A1/plan.pdf" },
    ]);
  });

  test("logs a failing Dropbox request once, with the request", async () => {
    const logError = vi.spyOn(logging, "logError");
    vi.mocked(getFilesInFolder).mockRejectedValue(new Error("Dropbox is down"));

    const response = await app.send("api/orders/A1/attachments");

    expect(response.status).toBe(500);
    expect(logError).toHaveBeenCalledExactlyOnceWith(
      "Unexpected error in GET /api/orders/A1/attachments",
      expect.objectContaining({ message: "Dropbox is down" }),
    );
  });

  test("uploads a file and removes the temporary copy", async () => {
    const response = await upload("file");

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      name: "plan.pdf",
      link: "https://dropbox/v3/attachments/A1/plan.pdf",
    });
    const [remotePath, localPath] = vi.mocked(uploadFile).mock.lastCall!;
    expect(remotePath).toBe("/v3/attachments/A1/plan.pdf");
    expect(existsSync(localPath)).toBe(false);
  });

  test("logs a failing upload once and still removes the temporary copy", async () => {
    const logError = vi.spyOn(logging, "logError");
    vi.mocked(uploadFile).mockRejectedValue(new Error("Upload failed"));

    const response = await upload("file");

    expect(response.status).toBe(500);
    expect(logError).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining("POST /api/orders/A1/attachments"),
      expect.objectContaining({ message: "Upload failed" }),
    );
    expect(existsSync(vi.mocked(uploadFile).mock.lastCall![1])).toBe(false);
  });

  test("rejects an upload without the file field with a warning", async () => {
    const logError = vi.spyOn(logging, "logError");
    const logWarn = vi.spyOn(logging, "logWarn");

    const response = await upload("other");

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: { code: ErrorCode.INTERNAL, detail: "No file in the field 'file', only in: other" },
    });
    expect(logWarn).toHaveBeenCalledExactlyOnceWith(expect.stringContaining("only in: other"));
    expect(logError).not.toHaveBeenCalled();
    expect(uploadFile).not.toHaveBeenCalled();
  });
});
