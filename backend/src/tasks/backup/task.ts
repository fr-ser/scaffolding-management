import { logError, logInfo, logUncaughtExceptions } from "@/helpers/logging";
import { runBackup } from "@/tasks/backup/backup";

logUncaughtExceptions();

logInfo("Starting backup task");

runBackup()
  .then(() => {
    logInfo("backup task finished");
  })
  .catch((err) => {
    logError("Error in backup task", err);
    process.exitCode = 1;
  });
