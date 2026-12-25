// Runs a task of the active version for the crontab (see "CRON" in deployment/README.md),
// in the same folder and with the same .env and database as PM2 runs the app.
//
// Usage: node ~/apps/deployment/run-task.js <folder in dist/src/tasks, e.g. backup>
const path = require("node:path");

const { apps } = require("./pm2.config.js");

const [taskName] = process.argv.slice(2);
if (!taskName) throw new Error("Usage: run-task.js <task>");

const { cwd, env } = apps[0];
process.chdir(path.resolve(__dirname, cwd));
Object.assign(process.env, env);
require(path.resolve("dist/src/tasks", taskName, "task.js"));
