import { ErrorCode } from "@/global/types/backendTypes";
import { ApiError } from "@/helpers/apiErrors";

export interface LogFilter {
  /** Keep only lines matching this regular expression (like `grep -E`). */
  grep?: string;
  /** Drop lines matching this regular expression (like `grep -v -E`). */
  exclude?: string;
  /** Match `grep` and `exclude` case-insensitively (like `grep -i`). */
  ignoreCase?: boolean;
  /** Also keep this many lines before and after every `grep` match (like `grep -C`). */
  context?: number;
  /** Keep only the last lines after filtering (like `tail -n`). */
  tail?: number;
}

// Loggers often color their output even when it goes to a file.
// eslint-disable-next-line no-control-regex
const ANSI_ESCAPE_CODES = /\x1b\[[0-9;]*m/g;

function toRegExp(pattern: string | undefined, flags: string, param: string) {
  if (pattern === undefined) return undefined;
  try {
    return new RegExp(pattern, flags);
  } catch {
    throw new ApiError(ErrorCode.INVALID_PAYLOAD, 400, `Invalid regular expression in '${param}'`);
  }
}

/** Strips color codes from a log and filters its lines like `grep -E -v -i -C | tail -n`. */
export function filterLog(text: string, filter: LogFilter = {}): string {
  const flags = filter.ignoreCase ? "i" : "";
  const grep = toRegExp(filter.grep, flags, "grep");
  const exclude = toRegExp(filter.exclude, flags, "exclude");

  const lines = text.replace(ANSI_ESCAPE_CODES, "").split("\n");
  if (lines.at(-1) === "") lines.pop();

  let kept = lines.map(() => grep === undefined);
  if (grep !== undefined) {
    const context = filter.context ?? 0;
    lines.forEach((line, index) => {
      if (!grep.test(line)) return;
      const end = Math.min(lines.length - 1, index + context);
      for (let i = Math.max(0, index - context); i <= end; i++) kept[i] = true;
    });
  }
  if (exclude !== undefined) {
    kept = kept.map((isKept, index) => isKept && !exclude.test(lines[index]));
  }

  let result = lines.filter((_, index) => kept[index]);
  if (filter.tail !== undefined) {
    result = filter.tail === 0 ? [] : result.slice(-filter.tail);
  }
  return result.map((line) => line + "\n").join("");
}
