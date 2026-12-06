// Database helpers for the deployment Makefile.
// Run it from inside an app install: it reads DB_PATH from that install's .env
// and uses that install's dotenv and better-sqlite3 packages.
//
// Usage:
//   node ~/apps/deployment/database.js path             print the absolute database path
//   node ~/apps/deployment/database.js backup <target>  write a consistent copy of the database to <target>
//   node ~/apps/deployment/database.js check            fail if the integrity or foreign key check finds problems
//   node ~/apps/deployment/database.js migration-count  print the number of migrations applied to the database
const fs = require("node:fs");
const path = require("node:path");

function requireFromInstall(name) {
  return require(require.resolve(name, { paths: [process.cwd()] }));
}

function getDatabasePath() {
  const dotenv = requireFromInstall("dotenv");
  const { DB_PATH } = dotenv.parse(fs.readFileSync(".env"));
  if (!DB_PATH) throw new Error(`DB_PATH is not set in ${path.resolve(".env")}`);
  return path.resolve(DB_PATH);
}

function openDatabase(options) {
  const Database = requireFromInstall("better-sqlite3");
  return new Database(getDatabasePath(), { fileMustExist: true, ...options });
}

async function backup(target) {
  if (!target) throw new Error("Usage: database.js backup <target>");
  if (fs.existsSync(target)) throw new Error(`Backup target ${target} already exists`);
  const database = openDatabase({ readonly: true });
  try {
    // SQLite's backup API gives a consistent copy, even while the app is writing.
    await database.backup(target);
  } finally {
    database.close();
  }
  console.log(`Backed up ${database.name} to ${target}`);
}

function check() {
  const database = openDatabase({ readonly: true });
  try {
    const integrity = database.pragma("integrity_check");
    const integrityOk = integrity.length === 1 && integrity[0].integrity_check === "ok";
    if (!integrityOk) console.error("Integrity check failed:", integrity);

    const foreignKeyViolations = database.pragma("foreign_key_check");
    if (foreignKeyViolations.length > 0) {
      console.error("Foreign key check failed:", foreignKeyViolations);
    }

    if (!integrityOk || foreignKeyViolations.length > 0) process.exit(1);
  } finally {
    database.close();
  }
  console.log(`Database check passed for ${database.name}`);
}

function migrationCount() {
  const database = openDatabase({ readonly: true });
  try {
    // TypeORM records each applied migration as a row in its "migrations" table.
    const table = database
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'migrations'")
      .get();
    const count = table
      ? database.prepare('SELECT COUNT(*) AS count FROM "migrations"').get().count
      : 0;
    process.stdout.write(String(count));
  } finally {
    database.close();
  }
}

async function main() {
  const [command, argument] = process.argv.slice(2);
  switch (command) {
    case "path":
      process.stdout.write(getDatabasePath());
      break;
    case "backup":
      await backup(argument);
      break;
    case "check":
      check();
      break;
    case "migration-count":
      migrationCount();
      break;
    default:
      throw new Error("Usage: database.js path | backup <target> | check | migration-count");
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
