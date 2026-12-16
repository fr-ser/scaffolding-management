import vm from "node:vm";

import { ErrorCode } from "@/global/types/backendTypes";
import { ApiError } from "@/helpers/apiErrors";
import { LOG_LEVELS, LogLevel, getLogLevel } from "@/helpers/logging";

export interface LogFilter {
  /** Keep only lines of at least this level, e.g. `WARN` for warnings and errors. */
  level?: LogLevel;
  /** Keep only lines matching this regular expression (like `grep -E`). */
  grep?: string;
  /** Drop lines matching this regular expression (like `grep -v -E`). */
  exclude?: string;
  /** Match `grep` and `exclude` case-insensitively (like `grep -i`). */
  ignoreCase?: boolean;
  /** Also keep this many lines before and after every match of `grep` and `level` (like `grep -C`). */
  context?: number;
  /** Keep only the last lines after filtering (like `tail -n`). */
  tail?: number;
}

// Loggers often color their output even when it goes to a file.
// eslint-disable-next-line no-control-regex
const ANSI_ESCAPE_CODES = /\x1b\[[0-9;]*m/g;

/** Removes the color codes of a log. */
export function stripColors(text: string): string {
  return text.replace(ANSI_ESCAPE_CODES, "");
}

function toRegExp(pattern: string | undefined, flags: string, param: string) {
  if (pattern === undefined) return undefined;
  try {
    return new RegExp(pattern, flags);
  } catch {
    throw new ApiError(ErrorCode.INVALID_PAYLOAD, 400, `Invalid regular expression in '${param}'`);
  }
}

/**
 * A regular expression can backtrack for minutes on a single line (e.g. `(a+)+$`),
 * which would block the whole server, so matching runs with a time limit.
 */
const REGEXP_TIMEOUT_MS = 1000;

function matchLines(lines: string[], pattern: RegExp, param: string): boolean[] {
  const context = vm.createContext({ lines, pattern, matches: [] });
  try {
    vm.runInContext("matches = lines.map((line) => pattern.test(line))", context, {
      timeout: REGEXP_TIMEOUT_MS,
    });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ERR_SCRIPT_EXECUTION_TIMEOUT") throw error;
    throw new ApiError(
      ErrorCode.INVALID_PAYLOAD,
      400,
      `The regular expression in '${param}' takes too long`,
    );
  }
  return Array.from(context.matches as boolean[]);
}

/** Lines without a level (e.g. written before the logger had levels) never match. */
function matchLevel(lines: string[], minimumLevel: LogLevel): boolean[] {
  const minimumRank = LOG_LEVELS.indexOf(minimumLevel);
  return lines.map((line) => {
    const level = getLogLevel(line);
    return level !== undefined && LOG_LEVELS.indexOf(level) >= minimumRank;
  });
}

/**
 * Strips color codes from a log and filters its lines like `grep -E -v -i -C | tail -n`.
 * A line matches if it has the `level` and matches `grep`.
 */
export function filterLog(text: string, filter: LogFilter = {}): string {
  const flags = filter.ignoreCase ? "i" : "";
  const grep = toRegExp(filter.grep, flags, "grep");
  const exclude = toRegExp(filter.exclude, flags, "exclude");

  const lines = stripColors(text).split("\n");
  if (lines.at(-1) === "") lines.pop();

  const hasMatchFilter = grep !== undefined || filter.level !== undefined;
  let kept = lines.map(() => !hasMatchFilter);
  if (hasMatchFilter) {
    const context = filter.context ?? 0;
    const levelMatches = filter.level === undefined ? undefined : matchLevel(lines, filter.level);
    const grepMatches = grep === undefined ? undefined : matchLines(lines, grep, "grep");
    const matches = lines.map(
      (_, index) => (levelMatches?.[index] ?? true) && (grepMatches?.[index] ?? true),
    );
    lines.forEach((_, index) => {
      if (!matches[index]) return;
      const end = Math.min(lines.length - 1, index + context);
      for (let i = Math.max(0, index - context); i <= end; i++) kept[i] = true;
    });
  }
  if (exclude !== undefined) {
    const matches = matchLines(lines, exclude, "exclude");
    kept = kept.map((isKept, index) => isKept && !matches[index]);
  }

  let result = lines.filter((_, index) => kept[index]);
  if (filter.tail !== undefined) {
    result = filter.tail === 0 ? [] : result.slice(-filter.tail);
  }
  return result.map((line) => line + "\n").join("");
}
