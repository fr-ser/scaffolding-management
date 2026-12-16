import { beforeEach, describe, expect, test, vi } from "vitest";

import { TECH_EMAIL } from "@/config";
import { sendMail } from "@/services/email";
import { runBackup } from "@/tasks/backup/backup";
import { backupDatabase } from "@/tasks/backup/database_backup";
import { backupDocuments } from "@/tasks/backup/document_backup";

vi.mock("@/db", () => ({ initializeAppDataSource: vi.fn().mockResolvedValue({}) }));
vi.mock("@/services/email", () => ({ sendMail: vi.fn() }));
vi.mock("@/tasks/backup/database_backup", () => ({ backupDatabase: vi.fn() }));
vi.mock("@/tasks/backup/document_backup", () => ({ backupDocuments: vi.fn() }));
vi.mock("@/helpers/logging", () => ({ logInfo: vi.fn(), logWarn: vi.fn(), logError: vi.fn() }));

describe("backup task", () => {
  beforeEach(() => {
    vi.mocked(sendMail).mockReset();
    vi.mocked(backupDatabase).mockReset();
    vi.mocked(backupDocuments).mockReset();
  });

  test("sends no e-mail when both backups succeed", async () => {
    await runBackup();

    expect(backupDocuments).toHaveBeenCalledOnce();
    expect(backupDatabase).toHaveBeenCalledOnce();
    expect(sendMail).not.toHaveBeenCalled();
  });

  test("runs the database backup after a failed document backup and e-mails the error", async () => {
    vi.mocked(backupDocuments).mockRejectedValue(new Error("dropbox unavailable"));

    await expect(runBackup()).rejects.toThrow("Backup failed: Dokumenten-Backup");

    expect(backupDatabase).toHaveBeenCalledOnce();
    expect(sendMail).toHaveBeenCalledOnce();
    const [recipients, subject, message] = vi.mocked(sendMail).mock.calls[0];
    expect(recipients).toEqual([TECH_EMAIL]);
    expect(subject).toBe("WebApp - Backup fehlgeschlagen");
    expect(message).toContain("Dokumenten-Backup");
    expect(message).toContain("dropbox unavailable");
    expect(message).not.toContain("Datenbank-Backup");
  });

  test("collects the errors of both backups in one e-mail", async () => {
    vi.mocked(backupDocuments).mockRejectedValue(new Error("document error"));
    vi.mocked(backupDatabase).mockRejectedValue(new Error("database error"));

    await expect(runBackup()).rejects.toThrow("Backup failed: Dokumenten-Backup, Datenbank-Backup");

    expect(sendMail).toHaveBeenCalledOnce();
    const message = vi.mocked(sendMail).mock.calls[0][2];
    expect(message).toContain("document error");
    expect(message).toContain("database error");
  });

  test("still rethrows the backup error when the e-mail cannot be sent", async () => {
    vi.mocked(backupDatabase).mockRejectedValue(new Error("database error"));
    vi.mocked(sendMail).mockRejectedValue(new Error("smtp error"));

    await expect(runBackup()).rejects.toThrow("Backup failed: Datenbank-Backup");
  });
});
