// Database helpers for the deployment Makefile.
// Run it from inside an app install, as it uses that install's better-sqlite3 package.
//
// Usage:
//   node ~/apps/deployment/database.js backup <database> <target>  write a consistent copy of the database to <target>
//   node ~/apps/deployment/database.js check <database>            fail if the integrity or foreign key check finds problems
//   node ~/apps/deployment/database.js migration-count <database>  print the number of migrations applied to the database
const fs = require("node:fs");

function openDatabase(file, { readonly = true } = {}) {
  if (!file) throw new Error("The path of the database is missing");
  const Database = require(require.resolve("better-sqlite3", { paths: [process.cwd()] }));
  return new Database(file, { fileMustExist: true, readonly });
}

async function backup(file, target) {
  if (!target) throw new Error("Usage: database.js backup <database> <target>");
  if (fs.existsSync(target)) throw new Error(`Backup target ${target} already exists`);
  // Writable, as the stopped app may leave an interrupted write behind, which SQLite undoes before it reads.
  // A read-only connection cannot do that and fails with "attempt to write a readonly database".
  const database = openDatabase(file, { readonly: false });
  try {
    // SQLite's backup API gives a consistent copy, even while the app is writing.
    await database.backup(target);
  } finally {
    database.close();
  }
  console.log(`Backed up ${database.name} to ${target}`);
}

function check(file) {
  const database = openDatabase(file);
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

function migrationCount(file) {
  const database = openDatabase(file);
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
  const [command, file, target] = process.argv.slice(2);
  switch (command) {
    case "backup":
      await backup(file, target);
      break;
    case "check":
      check(file);
      break;
    case "migration-count":
      migrationCount(file);
      break;
    default:
      throw new Error(
        "Usage: database.js backup <database> <target> | check <database> | migration-count <database>",
      );
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
