import { stripColors } from "@/helpers/logFilter";

/** The timestamp at the start of a log line, and the level after it if there is one. */
const LINE_START = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z) (?:(?:INFO |WARN |ERROR) )?/;

interface TimedLine {
  line: string;
  /** The timestamp of the line, or of the last line before it that has one ("" before the first). */
  time: string;
}

function toTimedLines(text: string, tag: string | undefined): TimedLine[] {
  const lines = stripColors(text).split("\n");
  if (lines.at(-1) === "") lines.pop();
  let time = "";
  return lines.map((line) => {
    const start = LINE_START.exec(line);
    if (start) time = start[1];
    if (tag === undefined) return { line, time };
    // after the timestamp and level, so that the level filter still finds the level
    const prefixLength = start?.[0].length ?? 0;
    return { line: `${line.slice(0, prefixLength)}${tag} ${line.slice(prefixLength)}`, time };
  });
}

/**
 * Merges the application log and the cron log into one, ordered by the timestamps of their lines.
 * Lines without a timestamp, e.g. of a stack trace written by another program, stay after the line before them.
 * Every line of the cron log is tagged with `[cron]` after its timestamp and level.
 */
export function combineLogs(appLog: string, cronLog: string): string {
  const app = toTimedLines(appLog, undefined);
  const cron = toTimedLines(cronLog, "[cron]");
  const combined: string[] = [];
  let appIndex = 0;
  let cronIndex = 0;
  while (appIndex < app.length || cronIndex < cron.length) {
    // ISO timestamps in UTC sort as strings; at the same time the application log comes first
    const takeApp =
      cronIndex >= cron.length ||
      (appIndex < app.length && app[appIndex].time <= cron[cronIndex].time);
    combined.push(takeApp ? app[appIndex++].line : cron[cronIndex++].line);
  }
  return combined.map((line) => line + "\n").join("");
}
