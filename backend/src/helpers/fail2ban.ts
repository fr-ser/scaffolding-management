import { ExecFileException, execFile } from "node:child_process";

import {
  Fail2banBan,
  Fail2banJail,
  Fail2banJailConfig,
  Fail2banStatus,
} from "@/global/types/backendTypes";
import { logWarn } from "@/helpers/logging";

/** fail2ban answers within milliseconds; a hanging client must not keep the request open. */
const CLIENT_TIMEOUT_MS = 5000;

/**
 * The jails of deployment/fail2ban/jail.local in the order they are shown: the failed logins to the app and over SSH
 * before the scanners, which ban far more addresses. fail2ban lists its jails alphabetically.
 */
export const JAIL_ORDER = ["scaffolding", "sshd", "scaffolding-scanner"];

/** A jail with more bans, which are mostly scanners, lists only their IP addresses. */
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
export function parseJailNames(output: string): string[] {
  const jailList = /Jail list:\s*(.*)$/m.exec(output);
  if (!jailList) throw new Error(`Unexpected output of fail2ban-client status: ${output}`);
  return jailList[1].split(/,\s*/).filter((name) => name !== "");
}

function parseCounter(output: string, label: string): number {
  const counter = new RegExp(`${label}:\\s*(\\d+)`).exec(output);
  if (!counter) throw new Error(`No "${label}" in the output of fail2ban-client: ${output}`);
  return Number(counter[1]);
}

/** The IP addresses in the output of `fail2ban-client status <jail>`, e.g. `` `- Banned IP list:\t203.0.113.5 2001:db8::9``. */
export function parseBannedIps(output: string): string[] {
  const ipList = /Banned IP list:(.*)$/m.exec(output);
  if (!ipList) throw new Error(`No "Banned IP list" in the output of fail2ban-client: ${output}`);
  return ipList[1].split(/\s+/).filter((ip) => ip !== "");
}

/**
 * A time that fail2ban printed: the local time of the server, on which the backend runs too.
 * @returns Unix seconds
 */
function parseLocalTime(text: string): number {
  const [year, month, day, hours, minutes, seconds] = text.split(/[- :]/).map(Number);
  return new Date(year, month - 1, day, hours, minutes, seconds).getTime() / 1000;
}

/**
 * The bans in the output of `fail2ban-client get <jail> banip --with-time`, one per line:
 * `<ip> \t<start> + <ban seconds> = <end>`, where -1 ban seconds is a permanent ban.
 */
export function parseBans(output: string): Fail2banBan[] {
  return output
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => {
      const ban = /^(\S+)\s+(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d) \+ (-?\d+) = /.exec(line);
      if (!ban) throw new Error(`Unexpected ban in the output of fail2ban-client: ${line}`);
      const bannedSince = parseLocalTime(ban[2]);
      const banSeconds = Number(ban[3]);
      return {
        ip: ban[1],
        banned_since: bannedSince,
        banned_until: banSeconds < 0 ? null : bannedSince + banSeconds,
      };
    });
}

/** The time units of fail2ban and their seconds; a number without a unit is in seconds. */
const DURATION_UNITS: [RegExp, number][] = [
  [/^(s|sec|seconds?)?$/i, 1],
  [/^(m|min|minutes?)$/i, 60],
  [/^(h|hours?)$/i, 60 * 60],
  [/^(d|days?)$/i, 24 * 60 * 60],
  [/^(w|weeks?)$/i, 7 * 24 * 60 * 60],
  [/^(mon?|months?)$/i, (365.25 * 24 * 60 * 60) / 12],
  [/^(y|years?)$/i, 365.25 * 24 * 60 * 60],
];

/**
 * A duration as written in the configuration of fail2ban, e.g. `1h`, `1d 12h` or `600`.
 * @returns seconds, or null for a negative duration, which means forever
 */
export function parseDuration(text: string): number | null {
  if (/^-\d+$/.test(text)) return null;
  const parts = [...text.matchAll(/(\d+)\s*([a-z]*)\s*/gi)];
  if (parts.length === 0 || parts.map((part) => part[0]).join("") !== text)
    throw new Error(`Unexpected duration in the configuration of fail2ban: ${text}`);
  return parts.reduce((seconds, [, amount, unitName]) => {
    const unit = DURATION_UNITS.find(([pattern]) => pattern.test(unitName));
    if (!unit) throw new Error(`Unexpected duration in the configuration of fail2ban: ${text}`);
    return seconds + Number(amount) * unit[1];
  }, 0);
}

/**
 * The configuration of each jail in the output of `fail2ban-client -d`, which prints one Python list per line, e.g.
 * `['set', 'sshd', 'maxretry', 5]`, `['set', 'sshd', 'bantime', '1h']` or `['set', 'sshd', 'addignoreip', '::1']`.
 */
export function parseJailConfigs(output: string): Map<string, Fail2banJailConfig> {
  const optionsByJail = new Map<string, Record<string, string[] | undefined>>();
  for (const [, jail, option, values] of output.matchAll(
    /^\['set', '([^']+)', '(maxretry|findtime|bantime|bantime\.increment|bantime\.maxtime|addignoreip)'(.*)\]$/gm,
  )) {
    const options = optionsByJail.get(jail) ?? {};
    // strings are quoted, numbers and booleans are not
    options[option] = [...values.matchAll(/, (?:'([^']*)'|([^',]+))/g)].map(
      ([, text, literal]) => text ?? literal,
    );
    optionsByJail.set(jail, options);
  }

  const configs = new Map<string, Fail2banJailConfig>();
  for (const [jail, options] of optionsByJail) {
    const getValue = (option: string): string => {
      const value = options[option]?.[0];
      if (value === undefined)
        throw new Error(`No "${option}" of the jail ${jail} in the output of fail2ban-client -d`);
      return value;
    };
    const findTime = parseDuration(getValue("findtime"));
    if (findTime === null) throw new Error(`Negative "findtime" of the jail ${jail}`);
    // empty or missing if it is not configured
    const maxBanTime = options["bantime.maxtime"]?.[0];
    configs.set(jail, {
      max_retry: Number(getValue("maxretry")),
      find_time: findTime,
      ban_time: parseDuration(getValue("bantime")),
      ban_time_increment: options["bantime.increment"]?.[0] === "True",
      max_ban_time: maxBanTime ? parseDuration(maxBanTime) : null,
      ignored_ips: options.addignoreip ?? [],
    });
  }
  return configs;
}

/**
 * Reads the configuration files of fail2ban, which include the settings that only exist on the server.
 * The running fail2ban would need a call of the client for each setting of each jail, and differs from the files only
 * if they were changed without a reload.
 * The status is useful without the configuration too, so it does not fail if the configuration cannot be read.
 */
async function getJailConfigs(client: Fail2banClient): Promise<Map<string, Fail2banJailConfig>> {
  try {
    return parseJailConfigs(await client(["-d"]));
  } catch (error) {
    logWarn("The configuration of fail2ban could not be read", error);
    return new Map();
  }
}

/** The bans with their times, which need another call of the client, so it runs only if they are shown. */
async function getDetailedBans(
  name: string,
  bannedIps: string[],
  client: Fail2banClient,
): Promise<Fail2banBan[] | null> {
  if (bannedIps.length === 0) return [];
  if (bannedIps.length > MAX_DETAILED_BANS) return null;
  return parseBans(await client(["get", name, "banip", "--with-time"]));
}

async function getJail(
  name: string,
  client: Fail2banClient,
): Promise<Omit<Fail2banJail, "config">> {
  const status = await client(["status", name]);
  const bannedIps = parseBannedIps(status);
  return {
    name,
    currently_failed: parseCounter(status, "Currently failed"),
    total_failed: parseCounter(status, "Total failed"),
    total_banned: parseCounter(status, "Total banned"),
    banned_ips: bannedIps,
    bans: await getDetailedBans(name, bannedIps, client),
  };
}

/** The jails of fail2ban in the order of `JAIL_ORDER`, their bans and configuration, or why there are none. */
export async function getFail2banStatus(
  client: Fail2banClient = runFail2banClient,
): Promise<Fail2banStatus> {
  let overview: string;
  try {
    overview = await client(["status"]);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return { state: "not_installed" };
    return { state: "not_running", detail: getClientErrorDetail(error as ExecFileException) };
  }
  const names = parseJailNames(overview).sort((a, b) => getJailRank(a) - getJailRank(b));
  const [configs, jails] = await Promise.all([
    getJailConfigs(client),
    Promise.all(names.map((name) => getJail(name, client))),
  ]);
  return {
    state: "running",
    jails: jails.map((jail) => ({ ...jail, config: configs.get(jail.name) ?? null })),
  };
}
