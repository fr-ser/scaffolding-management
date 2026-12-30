import { ObjectLiteral } from "typeorm";

/**
 * An SQL function for `contains`: SQLite ignores the case only of the letters A to Z, so "MÜLLER" would not find "Müller".
 * It is added to every database connection (see `getDataSourceConfig`).
 */
export const LOWER_CASE_FUNCTION = "unicode_lower";
export const toLowerCase = (value: unknown) =>
  typeof value === "string" ? value.toLowerCase() : value;

/** The condition that an SQL expression contains the text of the parameter, see `getSearchPattern`. */
export function contains(expression: string, parameter = "search"): string {
  return `${LOWER_CASE_FUNCTION}(${expression}) LIKE :${parameter} ESCAPE '\\'`;
}

/** The value of the parameter: "%" and "_" are searched for like any other character, not as wildcards. */
export function getSearchPattern(search: string): string {
  return `%${toLowerCase(search.trim().replace(/[\\%_]/g, "\\$&"))}%`;
}

/**
 * The condition that every word of the search is in one of the given columns, in any order,
 * as users write "Max Miller" and "Miller Max".
 */
export function everyWordContained(
  columns: string[],
  search: string,
): { condition: string; parameters: ObjectLiteral } {
  const words = search.trim().split(/\s+/);
  const conditions = words.map(
    (_, index) => `(${columns.map((column) => contains(column, `word${index}`)).join(" OR ")})`,
  );
  return {
    condition: `(${conditions.join(" AND ")})`,
    parameters: Object.fromEntries(
      words.map((word, index) => [`word${index}`, getSearchPattern(word)]),
    ),
  };
}

/** The columns with the name of a client. */
export const getClientNameColumns = (alias: string) =>
  ["first_name", "last_name", "company_name"].map((column) => `${alias}.${column}`);
