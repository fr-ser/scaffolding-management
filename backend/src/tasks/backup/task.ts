import { log } from "@/helpers/logging";
import { runBackup } from "@/tasks/backup/backup";

log("Starting backup task");

runBackup()
  .then(() => {
    log("backup task finished");
  })
  .catch((err) => {
    log("Error in backup task", err);
    process.exitCode = 1;
  });
