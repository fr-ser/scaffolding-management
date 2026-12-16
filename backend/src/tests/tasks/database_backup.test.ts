import { mkdtempSync } from "node:fs";
import { rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import Database from "better-sqlite3";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";

import { getBusinessDate } from "@/helpers/dates";
import { getFilesInFolder, uploadFile } from "@/services/dropbox";
import { backupDatabase } from "@/tasks/backup/database_backup";

const { databasePath } = vi.hoisted(() => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { mkdtempSync } = require("node:fs");
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { join } = require("node:path");
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { tmpdir } = require("node:os");
  return { databasePath: join(mkdtempSync(join(tmpdir(), "database-backup-")), "live.db") };
});

vi.mock("@/config", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/config")>()),
  DB_PATH: databasePath,
}));
vi.mock("@/services/dropbox", () => ({
  deleteFile: vi.fn(),
  getFilesInFolder: vi.fn().mockResolvedValue([]),
  uploadFile: vi.fn(),
}));
vi.mock("@/helpers/logging", () => ({ logInfo: vi.fn(), logWarn: vi.fn(), logError: vi.fn() }));

describe("database backup", () => {
  const checkDirectory = mkdtempSync(path.join(os.tmpdir(), "database-backup-check-"));

  beforeAll(() => {
    const database = new Database(databasePath);
    database.exec("CREATE TABLE item (name TEXT); INSERT INTO item VALUES ('kept');");
    database.close();
  });

  afterAll(async () => {
    await rm(path.dirname(databasePath), { recursive: true });
    await rm(checkDirectory, { recursive: true });
  });

  test("uploads a consistent snapshot named by the business date", async () => {
    let uploadedRows: unknown[] = [];
    let uploadedPath = "";
    vi.mocked(uploadFile).mockImplementation(async (_, localPath) => {
      uploadedPath = localPath;
      const copy = new Database(localPath, { readonly: true });
      uploadedRows = copy.prepare("SELECT name FROM item").all();
      copy.close();
    });

    await backupDatabase();

    expect(vi.mocked(uploadFile).mock.calls[0][0]).toBe(
      `/v3/backup/database/${getBusinessDate()}.db`,
    );
    // a snapshot, not the live file
    expect(uploadedPath).not.toBe(databasePath);
    expect(uploadedRows).toEqual([{ name: "kept" }]);
    expect(getFilesInFolder).toHaveBeenCalled();
  });
});
