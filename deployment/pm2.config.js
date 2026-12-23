const os = require("node:os");
const path = require("node:path");

// Outside the app folder, which every deployment replaces: fail2ban would read a copied log again from its start
// and count old failed logins as new ones (see "Log Files" in deployment/README.md).
const LOG_FILE_PATH = path.join(os.homedir(), "apps/logs/app.log");

module.exports = {
  apps: [
    {
      interpreter: "/root/.nvm/versions/node/v26.14.0/bin/node",
      name: "scaffolding",
      script: "./dist/src/index.js",
      cwd: "../scaffolding/",
      error_file: LOG_FILE_PATH,
      out_file: LOG_FILE_PATH,
      // the file that /api/logs reads, takes precedence over the .env
      env: { LOG_FILE_PATH },
    },
  ],
};
