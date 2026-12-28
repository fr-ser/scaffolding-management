import { ExecFileException, execFile } from "node:child_process";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";

import { Fail2banStatus } from "@/global/types/backendTypes";
import { logWarn } from "@/helpers/logging";

const CONFIGURATION_FOLDER = "/etc/fail2ban";

/** fail2ban answers within milliseconds; a hanging client must not keep the request open. */
const CLIENT_TIMEOUT_MS = 5000;

/**
 * The jails of deployment/fail2ban/jail.local in the order they are shown: the failed logins to the app and over SSH
 * before the scanners, which ban far more addresses. fail2ban lists its jails alphabetically.
 */
export const JAIL_ORDER = ["scaffolding", "sshd", "scaffolding-scanner"];

/** A jail with more bans, which are mostly scanners, shows only their IP addresses, not when they start and end. */
export const MAX_DETAILED_BANS = 5;

/** Jails missing from `JAIL_ORDER` come last, in the order of fail2ban (`sort` is stable). */
function getJailRank(name: string): number {
  const rank = JAIL_ORDER.indexOf(name);
  return rank === -1 ? JAIL_ORDER.length : rank;
}

/** Runs `fail2ban-client` with the arguments and resolves with its output, or rejects like `execFile`. */
export type Fail2banClient = (args: string[]) => Promise<string>;

/**
 * Runs `fail2ban-client` without a shell, so the arguments are passed as they are.
 * It needs root, as the app runs on the server (see "fail2ban" in deployment/README.md).
 */
export const runFail2banClient: Fail2banClient = (args) =>
  new Promise((resolve, reject) => {
    execFile("fail2ban-client", args, { timeout: CLIENT_TIMEOUT_MS }, (error, stdout, stderr) => {
      if (error) reject(Object.assign(error, { stderr }));
      else resolve(stdout);
    });
  });

/**
 * Why `fail2ban-client` failed, e.g. that fail2ban is not running, from the last line it printed.
 * Its log lines start with a timestamp and the logger (`2026-12-17 09:53:46,143 fail2ban [123]: ERROR   ...`).
 */
function getClientErrorDetail(error: ExecFileException): string {
  if (error.killed)
    return `fail2ban-client did not answer within ${CLIENT_TIMEOUT_MS / 1000} seconds`;
  const lines = String(error.stderr ?? "")
    .split("\n")
    .filter((line) => line.trim() !== "");
  const lastLine = lines.at(-1);
  if (lastLine === undefined) return error.message;
  return lastLine.replace(/^.*?\b(?:ERROR|WARNING|CRITICAL)\s+/, "").trim();
}

/** The jail names in the output of `fail2ban-client status`, e.g. `` `- Jail list:\tscaffolding, sshd``. */
function parseJailNames(output: string): string[] {
  const jailList = /Jail list:\s*(.*)$/m.exec(output);
  if (!jailList) throw new Error(`Unexpected output of fail2ban-client status: ${output}`);
  return jailList[1].split(/,\s*/).filter((name) => name !== "");
}

/** The output of `fail2ban-client status <jail>`, followed by when each ban starts and ends unless there are too many. */
async function getJailStatus(name: string, client: Fail2banClient): Promise<string> {
  const status = (await client(["status", name])).trimEnd();
  const bans = Number(/Currently banned:\s*(\d+)/.exec(status)?.[1] ?? 0);
  if (bans === 0 || bans > MAX_DETAILED_BANS) return status;
  const banTimes = await client(["get", name, "banip", "--with-time"]);
  return `${status}\n\n${banTimes.trimEnd()}`;
}

/**
 * The local configuration files of fail2ban in the order in which it reads them, so later settings win.
 * Those in `jail.d` only exist on the server; the files of the fail2ban package are left out.
 * They differ from the running fail2ban only if they were changed without a reload.
 */
async function readConfiguration(folder: string): Promise<string> {
  const localFiles = (await readdir(path.join(folder, "jail.d")))
    .filter((name) => name.endsWith(".local"))
    .sort()
    .map((name) => path.join("jail.d", name));
  const contents = await Promise.all(
    ["jail.local", ...localFiles].map((name) => readFile(path.join(folder, name), "utf8")),
  );
  return contents.join("\n");
}

/** The settings of a section (e.g. `[sshd]`) under its name, without comments, or an empty string if there are none. */
function getSection(configuration: string, name: string): string {
  let currentSection: string | undefined;
  const settings = configuration.split("\n").filter((line) => {
    const header = /^\[(.+)\]\s*$/.exec(line);
    if (header) {
      currentSection = header[1];
      return false;
    }
    return currentSection === name && /^\s*[^\s#;]/.test(line);
  });
  return settings.length === 0 ? "" : [`[${name}]`, ...settings].join("\n");
}

/** The settings of all jails, then those of the jail, which override them. */
function getJailSettings(configuration: string, jail: string): string {
  return ["DEFAULT", jail]
    .map((section) => getSection(configuration, section))
    .filter((section) => section !== "")
    .join("\n\n");
}

/** The jails of fail2ban in the order of `JAIL_ORDER`, with their bans and settings, or why there are none. */
export async function getFail2banStatus(
  client: Fail2banClient = runFail2banClient,
  configurationFolder = CONFIGURATION_FOLDER,
): Promise<Fail2banStatus> {
  let overview: string;
  try {
    overview = await client(["status"]);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return { state: "not_installed" };
    return { state: "not_running", detail: getClientErrorDetail(error as ExecFileException) };
  }

  // the status is useful without the settings too
  let configuration: string | null = null;
  try {
    configuration = await readConfiguration(configurationFolder);
  } catch (error) {
    logWarn("The configuration of fail2ban could not be read", error);
  }

  const names = parseJailNames(overview).sort((a, b) => getJailRank(a) - getJailRank(b));
  const jails = await Promise.all(
    names.map(async (name) => ({
      name,
      status: await getJailStatus(name, client),
      settings: configuration && getJailSettings(configuration, name),
    })),
  );
  return { state: "running", jails };
}
