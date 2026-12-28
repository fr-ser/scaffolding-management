/**
 * Use on any filename built from user-controllable input (e.g. an email attachment name)
 * before it is written into an HTTP header or filesystem path.
 * Strips characters that could cause header injection (quotes, CR/LF) or path traversal
 * (slashes, "..") by replacing anything outside [A-Za-z0-9._-] with "_".
 * Not needed for filenames derived only from server-generated values (e.g. internal document IDs).
 */
export function sanitizeFilename(filename: string): string {
  return filename.replace(/[^A-Za-z0-9._-]/g, "_");
}
