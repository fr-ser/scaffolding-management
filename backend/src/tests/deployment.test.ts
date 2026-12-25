import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import Database from "better-sqlite3";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

// See "Data Folder" and "Log Files" in deployment/README.md

const REPOSITORY = path.join(__dirname, "../../..");
const DEPLOYMENT_FOLDER = path.join(REPOSITORY, "deployment");
const LOGROTATE = "/usr/sbin/logrotate";

const readRepositoryFile = (file: string) => fs.readFileSync(path.join(REPOSITORY, file), "utf8");

interface Pm2App {
  cwd: string;
  error_file: string;
  out_file: string;
  env?: { CONFIG_PATH: string; DB_PATH: string; LOG_FILE_PATH: string };
}

/** The app of a PM2 config, with its paths as on the server, where it runs as root. */
async function readPm2App(fileName: string): Promise<Pm2App> {
  const homedir = vi.spyOn(os, "homedir").mockReturnValue("/root");
  const config = await import(path.join(DEPLOYMENT_FOLDER, fileName));
  homedir.mockRestore();
  const app = config.default.apps[0] as Pm2App;
  const resolve = (file: string) => file.replace(/^~/, "/root");
  return { ...app, error_file: resolve(app.error_file), out_file: resolve(app.out_file) };
}

describe("paths on the server", () => {
  const DATA_FOLDER = "/root/apps/data/scaffolding";

  test("the data is in one folder, which deployments do not swap", async () => {
    const { env, out_file, error_file } = await readPm2App("pm2.config.js");
    expect(env).toEqual({
      CONFIG_PATH: `${DATA_FOLDER}/.env`,
      DB_PATH: `${DATA_FOLDER}/production.db`,
      // /api/logs reads the file that PM2 writes
      LOG_FILE_PATH: out_file,
    });
    expect(out_file).toBe(`${DATA_FOLDER}/logs/app.log`);
    expect(error_file).toBe(out_file);
  });

  test("fail2ban and logrotate use the files that PM2 writes", async () => {
    const production = await readPm2App("pm2.config.js");
    const uat = await readPm2App("pm2.uat.config.js");
    const appLogs = [production.out_file, uat.out_file];
    expect(uat.error_file).toBe(uat.out_file);

    const jails = readRepositoryFile("deployment/fail2ban/jail.local");
    const logPaths = [...jails.matchAll(/^logpath\s*=\s*(.*(?:\n[ \t]+\S+)*)/gm)].map(([, value]) =>
      value.split(/\s+/),
    );
    expect(logPaths).toEqual([appLogs, appLogs]);

    const logrotate = readRepositoryFile("deployment/logrotate.conf");
    const rotatedFiles = /^(\/.*) \{$/m.exec(logrotate)?.[1].split(" ");
    expect(rotatedFiles?.sort()).toEqual([...appLogs, `${DATA_FOLDER}/logs/cron.log`].sort());
  });

  test("the Makefiles and scripts use the data folder", () => {
    expect(readRepositoryFile("Makefile")).toMatch(/^DATA_DIR := ~\/apps\/data\/scaffolding$/m);
    expect(readRepositoryFile("deployment/Makefile")).toMatch(
      /^DATA_DIR := \$\(HOME\)\/apps\/data\/scaffolding$/m,
    );
    expect(readRepositoryFile("deployment/prepare-data.sh")).toMatch(
      /^DATA_DIR="\$HOME\/apps\/data\/scaffolding"$/m,
    );
  });

  test("both uploads create the log, as they bring the fail2ban configuration that needs it", () => {
    const makefile = readRepositoryFile("Makefile");
    for (const target of ["deploy-upload", "uat-deploy"]) {
      const recipe = new RegExp(`^${target}:.*\\n(?:\\t.*\\n)+`, "m").exec(makefile)?.[0] ?? "";
      const createsLog = recipe.indexOf("$(CREATE_LOG)");
      expect(createsLog).toBeGreaterThan(0);
      expect(createsLog).toBeLessThan(recipe.indexOf("./deployment "));
    }
  });

  test("the documented cron jobs run existing tasks through run-task.js and write to the cron log", () => {
    const jobs = readRepositoryFile("deployment/README.md")
      .split("\n")
      .filter((line) => /^[\d*]+ [\d*]+ .* >> /.test(line));
    expect(jobs).toHaveLength(3);
    for (const job of jobs) {
      const [, task, log] =
        / ~\/apps\/deployment\/run-task\.js (\w+) >> (\S+) 2>&1$/.exec(job) ?? [];
      expect(fs.existsSync(path.join(__dirname, "../tasks", task, "task.ts"))).toBe(true);
      expect(log.replace("~", "/root")).toBe(`${DATA_FOLDER}/logs/cron.log`);
    }
  });

  test("the log is emptied in place, as fail2ban counts old lines of a rewritten log again", () => {
    expect(readRepositoryFile("deployment/logrotate.conf")).toMatch(/^\s*copytruncate$/m);
  });
});

// Runs the scripts of the server in a temporary home folder.
// They are only made for Linux: other systems have different versions of the tools they use.
describe.runIf(process.platform === "linux")("scripts on the server", { timeout: 30_000 }, () => {
  const BACKEND_MODULES = path.join(REPOSITORY, "backend/node_modules");
  const OLD_ENV = "DB_PATH=./live.db\n";
  const INIT = `CREATE TABLE "thing" ("name" TEXT NOT NULL) STRICT`;
  const ADD_COLUMN = `ALTER TABLE "thing" ADD COLUMN "size" INTEGER`;
  const BROKEN = `ALTER TABLE "missing" DROP COLUMN "x"`;

  let home: string;
  const inApps = (...parts: string[]) => path.join(home, "apps", ...parts);
  const inData = (...parts: string[]) => inApps("data/scaffolding", ...parts);
  const read = (file: string) => fs.readFileSync(file, "utf8");
  const databasesIn = (folder: string) =>
    fs.readdirSync(folder).filter((file) => file.includes(".db"));

  const getEnv = () => ({ PATH: `${home}/bin:${process.env.PATH}`, HOME: home });
  /** Runs a target of deployment/Makefile; throws with its output if it fails. */
  const make = (target: string) => {
    const result = spawnSync("make", [`FAIL2BAN_ETC=${home}/etc/fail2ban`, target], {
      cwd: inApps("deployment"),
      // no variables of an outer make
      env: getEnv(),
      encoding: "utf8",
    });
    const output = result.stdout + result.stderr;
    if (result.status !== 0) throw new Error(output);
    return output;
  };

  /** Creates what an upload puts on the server, with a data source that reads its configuration like the app. */
  const createInstall = (folder: string, commit: string, migrations: string[]) => {
    fs.mkdirSync(inApps(folder, "dist/src/db"), { recursive: true });
    fs.mkdirSync(inApps(folder, "dist/static"), { recursive: true });
    fs.writeFileSync(inApps(folder, "dist/build-info.txt"), `commit=${commit}\n`);
    fs.writeFileSync(
      inApps(folder, "dist/src/db/dataSource.js"),
      `const { DataSource } = require("typeorm");
      require("dotenv").config({ path: process.env.CONFIG_PATH || ".env", quiet: true });
      const migrations = ${JSON.stringify(migrations)}.map((sql, index) => {
        const name = "Test" + (1700000000000 + index);
        return { [name]: class { async up(runner) { await runner.query(sql); } async down() {} } }[name];
      });
      const database = process.env.DB_PATH;
      module.exports = { default: new DataSource({ type: "better-sqlite3", database, migrations }) };`,
    );
  };
  const upload = (commit: string, migrations: string[]) => {
    fs.rmSync(inApps("next-scaffolding"), { recursive: true, force: true });
    createInstall("next-scaffolding", commit, migrations);
    // CREATE_LOG in the root Makefile
    fs.mkdirSync(inData("logs"), { recursive: true });
    fs.writeFileSync(inData("logs/app.log"), "", { flag: "a" });
    // backups are named by second and version, which two upgrades within a test could share
    fs.rmSync(inApps("database-backups"), { recursive: true, force: true });
  };
  const liveCommit = () => read(inApps("scaffolding/dist/build-info.txt")).trim();

  const query = <T>(file: string, use: (database: Database.Database) => T) => {
    const database = new Database(file, { fileMustExist: true });
    try {
      return use(database);
    } finally {
      database.close();
    }
  };
  const addThing = (name: string, file = inData("production.db")) =>
    query(file, (database) =>
      database.prepare(`INSERT INTO "thing" ("name") VALUES (?)`).run(name),
    );
  const things = (file = inData("production.db")) =>
    query(file, (database) => database.prepare(`SELECT "name" FROM "thing"`).pluck().all());
  const columns = (file = inData("production.db")) =>
    query(file, (database) =>
      (database.pragma(`table_info("thing")`) as { name: string }[]).map(({ name }) => name),
    );
  const migrateInstall = (folder: string) =>
    execFileSync(
      "./node_modules/.bin/typeorm",
      ["migration:run", "--dataSource", "./dist/src/db/dataSource.js"],
      { cwd: inApps(folder), env: getEnv() },
    );

  /** What the stubs of pm2 and fail2ban were called with, and what was on the disk at that time. */
  const calls = () => {
    const file = path.join(home, "calls.log");
    return fs.existsSync(file) ? read(file).trim().split("\n") : [];
  };

  // a server from before the data folder: the data is in the app folder and the logs are in ~/apps/logs
  beforeEach(() => {
    home = fs.mkdtempSync(path.join(os.tmpdir(), "deployment-"));
    fs.cpSync(DEPLOYMENT_FOLDER, inApps("deployment"), { recursive: true });
    fs.mkdirSync(path.join(home, "etc/fail2ban/filter.d"), { recursive: true });

    fs.mkdirSync(path.join(home, "bin"));
    fs.symlinkSync(process.execPath, path.join(home, "bin/node"));
    const stubs = {
      pm2: `echo "pm2 $* (data $(test -e "$HOME/apps/data/scaffolding/.env" && echo moved || echo not moved))"`,
      systemctl: `echo "systemctl $* (log of $(stat -c %s "$HOME/apps/data/scaffolding/logs/app.log") bytes)"`,
      "fail2ban-client": "true",
      npm: "true",
    };
    for (const [name, command] of Object.entries(stubs)) {
      const redirect = command === "true" ? "" : ` >> "$HOME/calls.log"`;
      fs.writeFileSync(path.join(home, "bin", name), `#!/bin/sh\n${command}${redirect}\n`, {
        mode: 0o755,
      });
    }

    createInstall("scaffolding", "first", [INIT]);
    fs.writeFileSync(inApps("scaffolding/dist/static/logo_pdf.png"), "logo");
    fs.mkdirSync(inApps("scaffolding/node_modules/.bin"), { recursive: true });
    for (const name of ["better-sqlite3", "dotenv", "typeorm", ".bin/typeorm"]) {
      fs.symlinkSync(path.join(BACKEND_MODULES, name), inApps("scaffolding/node_modules", name));
    }
    fs.writeFileSync(inApps("scaffolding/.env"), OLD_ENV);
    migrateInstall("scaffolding");
    addThing("old", inApps("scaffolding/live.db"));
  });

  afterEach(() => {
    fs.rmSync(home, { recursive: true, force: true });
  });

  describe("first upgrade", () => {
    test("moves the .env and the database while the app is stopped", () => {
      fs.writeFileSync(inApps("scaffolding/production.copy.db"), "copy");
      upload("second", [INIT]);

      make("update");

      expect(liveCommit()).toBe("commit=second");
      expect(things()).toEqual(["old"]);
      expect(read(inData(".env"))).toBe(OLD_ENV);
      expect(read(inData("production.copy.db"))).toBe("copy");
      // no second copy that someone could mistake for the live one
      for (const folder of ["scaffolding", "backup-scaffolding"]) {
        expect(databasesIn(inApps(folder))).toEqual([]);
        expect(fs.existsSync(inApps(folder, ".env"))).toBe(false);
      }
      const [backup, ...otherBackups] = fs.readdirSync(inApps("database-backups"));
      expect(otherBackups).toEqual([]);
      expect(things(inApps("database-backups", backup))).toEqual(["old"]);
      expect(calls()[0]).toBe("pm2 delete scaffolding (data not moved)");
      expect(calls()).toContain("pm2 start pm2.config.js (data moved)");
    });

    test("does not overwrite files that are already in the data folder", () => {
      upload("second", [INIT]);
      fs.writeFileSync(inData(".env"), "DB_PATH=unused.db\n");
      fs.copyFileSync(inApps("scaffolding/live.db"), inData("production.db"));
      addThing("in the data folder");

      make("update");

      expect(read(inData(".env"))).toBe("DB_PATH=unused.db\n");
      expect(things()).toEqual(["old", "in the data folder"]);
      // nothing can use the outdated one by accident
      expect(read(inApps("backup-scaffolding/.env.outdated"))).toBe(OLD_ENV);
    });

    test("moves the journal of an interrupted write with its database", () => {
      fs.writeFileSync(inApps("scaffolding/live.db-journal"), "journal");
      upload("second", [INIT]);

      make("prepare-data");

      expect(read(inData("production.db-journal"))).toBe("journal");
      expect(databasesIn(inApps("scaffolding"))).toEqual([]);
    });

    test.each([".env", "live.db"])("does not stop the app if %s is missing", (file) => {
      fs.rmSync(inApps("scaffolding", file));
      upload("second", [INIT]);

      expect(() => make("update")).toThrow(`${file} is missing`);

      expect(liveCommit()).toBe("commit=first");
      expect(calls()).toEqual([]);
    });

    // fail2ban counts old failed logins again if it finds them in a log at a new path
    test("takes over the old logs as rotated logs, so that fail2ban starts with an empty log", () => {
      fs.mkdirSync(inApps("logs"));
      fs.writeFileSync(inApps("logs/app.log.1"), "oldest line\n");
      fs.writeFileSync(inApps("logs/app.log"), "old line\n");
      fs.writeFileSync(inApps("logs/cron.log"), "old cron line\n");
      upload("second", [INIT]);
      const { ino } = fs.statSync(inData("logs/app.log"));

      make("update");

      expect(fs.statSync(inData("logs/app.log"))).toMatchObject({ ino, size: 0 });
      expect(read(inData("logs/app.log.1"))).toBe("oldest line\nold line\n");
      expect(read(inData("logs/cron.log.1"))).toBe("old cron line\n");
      expect(calls()).toContain("systemctl reload-or-restart fail2ban (log of 0 bytes)");

      fs.writeFileSync(inData("logs/app.log"), "new line\n");
      fs.writeFileSync(inData("logs/app.log.1"), "rotated line\n");
      upload("third", [INIT]);
      make("update");

      expect(fs.statSync(inData("logs/app.log")).ino).toBe(ino);
      expect(read(inData("logs/app.log"))).toBe("new line\n");
      expect(read(inData("logs/app.log.1"))).toBe("rotated line\n");
    });
  });

  describe("upgrade and revert", () => {
    test("without migrations keep the database, its new data and the .env", () => {
      upload("second", [INIT]);
      make("update");
      const { ino } = fs.statSync(inData("production.db"));
      upload("third", [INIT]);

      make("update");
      expect(liveCommit()).toBe("commit=third");
      addThing("new");
      fs.writeFileSync(inData(".env"), "CHANGED=true\n");
      make("revert");

      expect(liveCommit()).toBe("commit=second");
      expect(fs.statSync(inData("production.db")).ino).toBe(ino);
      expect(things()).toEqual(["old", "new"]);
      expect(read(inData(".env"))).toBe("CHANGED=true\n");
      expect(databasesIn(inData())).toEqual(["production.db"]);
    });

    test("with migrations bring back the database from before them and keep the replaced one", () => {
      upload("second", [INIT, ADD_COLUMN]);

      make("update");
      expect(columns()).toEqual(["name", "size"]);
      expect(things()).toEqual(["old"]);
      expect(columns(inData("backup-production.db"))).toEqual(["name"]);
      addThing("new");
      fs.writeFileSync(inData(".env"), "CHANGED=true\n");
      // of a write that was interrupted when the app was stopped
      fs.writeFileSync(inData("production.db-journal"), "journal");
      make("revert");

      expect(liveCommit()).toBe("commit=first");
      expect(columns()).toEqual(["name"]);
      expect(things()).toEqual(["old"]);
      expect(read(inData(".env"))).toBe("CHANGED=true\n");
      // SQLite would apply it to the wrong database
      expect(fs.existsSync(inData("production.db-journal"))).toBe(false);
      expect(read(inData("reverted-production.db-journal"))).toBe("journal");
      fs.rmSync(inData("reverted-production.db-journal"));
      expect(things(inData("reverted-production.db"))).toEqual(["old", "new"]);
    });

    test("does not bring back the database from before an earlier upgrade", () => {
      upload("second", [INIT, ADD_COLUMN]);
      make("update");
      addThing("new");
      upload("third", [INIT, ADD_COLUMN]);
      make("update");

      make("revert");

      expect(liveCommit()).toBe("commit=second");
      expect(columns()).toEqual(["name", "size"]);
      expect(things()).toEqual(["old", "new"]);
    });

    test("a failed migration starts the previous version with its unchanged database", () => {
      upload("second", [INIT, ADD_COLUMN, BROKEN]);

      expect(() => make("update")).toThrow("no such table: missing");

      expect(liveCommit()).toBe("commit=first");
      expect(columns()).toEqual(["name"]);
      expect(things()).toEqual(["old"]);
      expect(calls()).toContain("pm2 start pm2.config.js (data moved)");

      // the failed copy is not used by the next upgrade
      upload("third", [INIT]);
      make("update");
      expect(liveCommit()).toBe("commit=third");
      expect(columns()).toEqual(["name"]);
      expect(databasesIn(inData())).toEqual(["production.db"]);
    });

    test("does not stop the app if the live database is missing", () => {
      upload("second", [INIT]);
      make("update");
      upload("third", [INIT]);
      fs.rmSync(inData("production.db"));
      const callsBefore = calls();

      expect(() => make("update")).toThrow("data/scaffolding/production.db is missing");

      expect(calls()).toEqual(callsBefore);
    });

    test("a revert without a previous version does not touch the app", () => {
      expect(() => make("revert")).toThrow("There is no previous version to revert to");

      expect(liveCommit()).toBe("commit=first");
      expect(calls()).toEqual([]);
    });
  });

  // the new scripts are on the server, but the data is still in the app folder
  describe("after the upload and before the first upgrade", () => {
    /** The previous version as an upgrade from before the data folder left it, with copies of the data. */
    const createPreviousVersion = () => {
      fs.cpSync(inApps("scaffolding"), inApps("backup-scaffolding"), {
        recursive: true,
        verbatimSymlinks: true,
      });
      fs.writeFileSync(inApps("backup-scaffolding/dist/build-info.txt"), "commit=previous\n");
      fs.writeFileSync(inApps("scaffolding/.env"), `${OLD_ENV}CHANGED=true\n`);
      upload("second", [INIT]);
    };

    test("a revert keeps the current data if the last upgrade ran no migrations", () => {
      createPreviousVersion();
      addThing("new", inApps("scaffolding/live.db"));

      make("revert");

      expect(liveCommit()).toBe("commit=previous");
      expect(things()).toEqual(["old", "new"]);
      expect(read(inData(".env"))).toBe(`${OLD_ENV}CHANGED=true\n`);
      expect(fs.existsSync(inApps("scaffolding/.env"))).toBe(false);
    });

    test("a revert brings back the previous database if the last upgrade ran migrations", () => {
      createPreviousVersion();
      createInstall("scaffolding", "first", [INIT, ADD_COLUMN]);
      migrateInstall("scaffolding");
      addThing("new", inApps("scaffolding/live.db"));

      make("revert");

      expect(liveCommit()).toBe("commit=previous");
      expect(columns()).toEqual(["name"]);
      expect(things()).toEqual(["old"]);
      expect(things(inData("reverted-production.db"))).toEqual(["old", "new"]);
      expect(read(inData(".env"))).toBe(`${OLD_ENV}CHANGED=true\n`);
    });

    test("the database can be backed up and checked in its old place", () => {
      upload("second", [INIT]);

      make("backup-database");

      const [backup] = fs.readdirSync(inApps("database-backups"));
      expect(things(inApps("database-backups", backup))).toEqual(["old"]);
      expect(make("check-database")).toContain("Database check passed");
      expect(databasesIn(inApps("scaffolding"))).toEqual(["live.db"]);
      expect(calls()).toEqual([]);
    });
  });

  test("run-task.js runs a task of the active version with the paths of the app", () => {
    fs.mkdirSync(inApps("scaffolding/dist/src/tasks/test"), { recursive: true });
    fs.writeFileSync(
      inApps("scaffolding/dist/src/tasks/test/task.js"),
      `const { CONFIG_PATH, DB_PATH } = process.env;
      console.log(JSON.stringify([process.cwd(), CONFIG_PATH, DB_PATH]));`,
    );

    const output = execFileSync(process.execPath, [inApps("deployment/run-task.js"), "test"], {
      cwd: home,
      env: getEnv(),
      encoding: "utf8",
    });

    expect(JSON.parse(output)).toEqual([
      fs.realpathSync(inApps("scaffolding")),
      inData(".env"),
      inData("production.db"),
    ]);
  });

  describe("log rotation", () => {
    const INFO = "2026-01-01T10:00:00.000Z INFO  a request";
    const error = (text: string) => `2026-01-01T10:00:00.000Z ERROR ${text}`;
    const lines = (...values: string[]) => values.map((value) => `${value}\n`).join("");
    let log: string;

    beforeEach(() => {
      fs.mkdirSync(inData("logs"), { recursive: true });
      log = inData("logs/app.log");
    });

    /** What logrotate does right before it deletes the old log, which it has renamed to `<log>.2`. */
    const keepOldErrors = () => {
      execFileSync("sh", [inApps("deployment/keep-old-errors.sh"), `${log}.2`]);
    };

    test("adds the errors of the old log to the older errors", () => {
      const outOfMemory =
        "FATAL ERROR: Reached heap limit Allocation failed - JavaScript heap out of memory";
      const stackLine = error("    at someFunction (file.js:1:1)");
      const warning = "2026-01-01T10:00:00.000Z WARN  a rejected request for ERROR ";
      fs.writeFileSync(`${log}.errors`, lines(error("oldest")));
      fs.writeFileSync(`${log}.2`, lines(INFO, error("failed"), stackLine, warning, outOfMemory));

      keepOldErrors();

      expect(read(`${log}.errors`)).toBe(
        lines(error("oldest"), error("failed"), stackLine, outOfMemory),
      );
      expect(fs.readdirSync(inData("logs")).sort()).toEqual(["app.log.2", "app.log.errors"]);
    });

    test("creates no file without errors", () => {
      fs.writeFileSync(`${log}.2`, lines(INFO));

      keepOldErrors();

      expect(fs.readdirSync(inData("logs"))).toEqual(["app.log.2"]);
    });

    test("keeps the newest errors up to 1 MB", () => {
      const line = lines(error("old"));
      const maxBytes = 1024 * 1024;
      fs.writeFileSync(
        `${log}.errors`,
        lines(error("oldest")) + line.repeat(Math.floor(maxBytes / line.length)),
      );
      fs.writeFileSync(`${log}.2`, lines(error("newest")));

      keepOldErrors();

      const kept = read(`${log}.errors`);
      expect(kept.length).toBeLessThanOrEqual(maxBytes);
      expect(kept.length).toBeGreaterThan(maxBytes - 2 * line.length);
      expect(kept.startsWith(line)).toBe(true);
      expect(kept.endsWith(lines(error("newest")))).toBe(true);
    });

    // installed on the server and on the runners of GitHub Actions
    test.runIf(fs.existsSync(LOGROTATE))("logrotate keeps the errors and empties the log", () => {
      const config = path.join(home, "logrotate.conf");
      fs.writeFileSync(
        config,
        read(inApps("deployment/logrotate.conf")).replaceAll("/root/apps", inApps()),
        { mode: 0o644 },
      );
      const rotate = () =>
        execFileSync(LOGROTATE, ["--state", inData("logs/logrotate.state"), config]);
      const largeLog = lines(error("large"), INFO).repeat(30_000);
      fs.writeFileSync(`${log}.1`, lines(INFO, error("rotated")));
      fs.writeFileSync(log, lines(error("current")));

      rotate();
      expect(read(`${log}.1`)).toBe(lines(INFO, error("rotated")));
      expect(fs.existsSync(`${log}.errors`)).toBe(false);

      fs.writeFileSync(log, largeLog);
      const { ino } = fs.statSync(log);
      rotate();
      expect(fs.statSync(log)).toMatchObject({ ino, size: 0 });
      expect(read(`${log}.1`)).toBe(largeLog);
      // every line is in one file only
      expect(read(`${log}.errors`)).toBe(lines(error("rotated")));
      expect(fs.readdirSync(inData("logs")).sort()).toEqual([
        "app.log",
        "app.log.1",
        "app.log.errors",
        "logrotate.state",
      ]);
    });
  });
});
