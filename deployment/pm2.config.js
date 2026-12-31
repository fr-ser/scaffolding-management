const os = require("node:os");
const path = require("node:path");

// Outside the app folders, which every deployment swaps (see "Data Folder" in deployment/README.md).
// Keep the paths in step with logrotate.conf, fail2ban/jail.local and both Makefiles.
const DATA_FOLDER = path.join(os.homedir(), "apps/data/scaffolding");
const LOG_FILE_PATH = path.join(DATA_FOLDER, "logs/app.log");

module.exports = {
  apps: [
    {
      interpreter: "/root/.nvm/versions/node/v26.14.0/bin/node",
      name: "scaffolding",
      script: "./dist/src/index.js",
      cwd: "../scaffolding/",
      // longer than SHUTDOWN_TIMEOUT in backend/src/helpers/shutdown.ts, in which the app finishes its requests
      kill_timeout: 15_000,
      error_file: LOG_FILE_PATH,
      out_file: LOG_FILE_PATH,
      // These take precedence over the .env. The cron jobs get them too, through run-task.js.
      env: {
        CONFIG_PATH: path.join(DATA_FOLDER, ".env"),
        DB_PATH: path.join(DATA_FOLDER, "production.db"),
        // the file that /api/logs reads
        LOG_FILE_PATH,
      },
    },
  ],
};
