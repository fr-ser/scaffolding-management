module.exports = {
  apps: [
    {
      interpreter: "/root/.nvm/versions/node/v26.14.0/bin/node",
      name: "uat-scaffolding",
      script: "./dist/src/index.js",
      cwd: "../uat-scaffolding/",
      // longer than SHUTDOWN_TIMEOUT in backend/src/helpers/shutdown.ts, in which the app finishes its requests
      kill_timeout: 15_000,
      error_file: "~/apps/uat-scaffolding/app.log",
      out_file: "~/apps/uat-scaffolding/app.log",
    },
  ],
};
