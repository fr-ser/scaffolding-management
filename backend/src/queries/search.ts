/** The condition that an SQL expression contains the text of the parameter `:search`, see `getSearchPattern`. */
export function contains(expression: string): string {
  return `${expression} LIKE :search ESCAPE '\\'`;
}

/** The value of `:search`: "%" and "_" are searched for like any other character, not as wildcards. */
export function getSearchPattern(search: string): string {
  return `%${search.trim().replace(/[\\%_]/g, "\\$&")}%`;
}
