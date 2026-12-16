import { DB_PATH, TECH_EMAIL } from "@/config";
import { initializeAppDataSource } from "@/db";
import { logError } from "@/helpers/logging";
import { sendMail } from "@/services/email";
import { backupDatabase } from "@/tasks/backup/database_backup";
import { backupDocuments } from "@/tasks/backup/document_backup";

interface BackupFailure {
  step: string;
  error: unknown;
}

function formatError(error: unknown): string {
  if (error instanceof Error) return error.stack ?? `${error.name}: ${error.message}`;
  return String(error);
}

function getFailureEmailContent(failures: BackupFailure[]): string {
  const failuresText = failures
    .map(({ step, error }) => `${step}:\n${formatError(error)}`)
    .join("\n\n");

  return `Guten Tag,
das Backup ist fehlgeschlagen.

${failuresText}
`.trim();
}

/**
 * Make a backup of the database and documents:
 * - store all new documents as PDFs
 * - store a copy of the database
 * - clean up old database backup
 *
 * Both backups run to completion even if the other one fails.
 * Failures are e-mailed to the technical contact and then rethrown.
 */
export async function runBackup() {
  const failures: BackupFailure[] = [];

  try {
    const dataSource = await initializeAppDataSource(DB_PATH);
    await backupDocuments(dataSource);
  } catch (error) {
    logError("Error in document backup", error);
    failures.push({ step: "Dokumenten-Backup", error });
  }

  try {
    await backupDatabase();
  } catch (error) {
    logError("Error in database backup", error);
    failures.push({ step: "Datenbank-Backup", error });
  }

  if (failures.length === 0) return;

  try {
    await sendMail(
      [TECH_EMAIL],
      "WebApp - Backup fehlgeschlagen",
      getFailureEmailContent(failures),
    );
  } catch (error) {
    logError("Error sending the backup failure e-mail", error);
  }

  throw new Error(`Backup failed: ${failures.map(({ step }) => step).join(", ")}`);
}
