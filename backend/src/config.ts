import dotenv from "dotenv";
import path from "path";

// Variables that are already set take precedence over the file. In production `deployment/pm2.config.js` sets
// CONFIG_PATH, DB_PATH and LOG_FILE_PATH to the data folder, which deployments do not swap.
const DOTENV_FILE_PATH = process.env.CONFIG_PATH || ".env";
dotenv.config({ path: path.resolve(DOTENV_FILE_PATH) });

function getRequired(envKey: string): string {
  if (!process.env[envKey]) throw new Error(`missing environment variable: '${envKey}'`);
  return process.env[envKey] as string;
}

export const HTTP_PORT = process.env.HTTP_PORT || 3001;
export const STATIC_FILE_ROOT = process.env.STATIC_FILE_ROOT || "static";
// HTTPS
export const USE_HTTPS = process.env.USE_HTTPS === "true";
export const HTTPS_KEY_PATH = process.env.HTTPS_KEY_PATH;
export const HTTPS_CERT_PATH = process.env.HTTPS_CERT_PATH;
export const HTTPS_CA_PATH = process.env.HTTPS_CA_PATH;
export const HTTPS_PORT = process.env.HTTPS_PORT;
if (USE_HTTPS) {
  getRequired("HTTPS_KEY_PATH");
  getRequired("HTTPS_CERT_PATH");
  getRequired("HTTPS_CA_PATH");
  getRequired("HTTPS_PORT");
}
// Dropbox
export const DROPBOX_PATH_PREFIX = "/v3";
export const DROPBOX_REFRESH_TOKEN = getRequired("DROPBOX_REFRESH_TOKEN");
export const DROPBOX_CLIENT_ID = getRequired("DROPBOX_CLIENT_ID");
export const DROPBOX_CLIENT_SECRET = getRequired("DROPBOX_CLIENT_SECRET");
// Users
export const USER_ADMIN_NAME = getRequired("USER_ADMIN_NAME");
export const USER_ADMIN_PASSWORD = getRequired("USER_ADMIN_PASSWORD");
export const USER_PARTNER_NAME = getRequired("USER_PARTNER_NAME");
export const USER_PARTNER_PASSWORD = getRequired("USER_PARTNER_PASSWORD");
export const USER_INVOICING_NAME = getRequired("USER_INVOICING_NAME");
export const USER_INVOICING_PASSWORD = getRequired("USER_INVOICING_PASSWORD");
export const USER_EMPLOYEE_NAME = getRequired("USER_EMPLOYEE_NAME");
export const USER_EMPLOYEE_PASSWORD = getRequired("USER_EMPLOYEE_PASSWORD");

/**
 * Parses an optional user from its name and password variables.
 * Both variables must be set, or neither.
 */
export function parseOptionalUser(
  env: Record<string, string | undefined>,
  variables: { name: string; password: string },
): { name: string; password: string } | undefined {
  const name = env[variables.name];
  const password = env[variables.password];
  if (!name && !password) return undefined;
  if (!name || !password) {
    throw new Error(`${variables.name} and ${variables.password} must be set together`);
  }
  return { name, password };
}

/**
 * Fails if two users share a name, as the name decides which password and permissions count.
 * Takes the user names by their variables; an optional user that is not configured has none.
 */
export function assertDifferentUserNames(userNames: Record<string, string | undefined>) {
  const variablesByName = new Map<string, string>();
  for (const [variable, userName] of Object.entries(userNames)) {
    if (userName === undefined) continue;
    const otherVariable = variablesByName.get(userName);
    if (otherVariable) throw new Error(`${otherVariable} and ${variable} must differ`);
    variablesByName.set(userName, variable);
  }
}

/** The optional system administrator: full access, the only user with the debug page. */
export const SYSADMIN_USER = parseOptionalUser(process.env, {
  name: "USER_SYSADMIN_NAME",
  password: "USER_SYSADMIN_PASSWORD",
});
assertDifferentUserNames({
  USER_ADMIN_NAME,
  USER_PARTNER_NAME,
  USER_INVOICING_NAME,
  USER_EMPLOYEE_NAME,
  USER_SYSADMIN_NAME: SYSADMIN_USER?.name,
});

const LOOPBACK_HOSTS = ["localhost", "127.0.0.1", "[::1]"];

/** Whether the URL leads to the computer it is opened on, where plain HTTP is safe. */
export function isLoopbackUrl(url: URL): boolean {
  return url.protocol === "http:" && LOOPBACK_HOSTS.includes(url.hostname);
}

export interface McpConfig {
  /** The address AI assistants reach the app at, without a path or trailing slash. */
  publicUrl: string;
  /** Signs the tokens of the assistants. */
  secret: string;
  /** The hosts of the assistants that may be connected; programs on the user's own computer always may. */
  redirectHosts: string[];
}

/** Parses the access of AI assistants, which is off without `MCP_PUBLIC_URL`. */
export function parseMcpConfig(env: Record<string, string | undefined>): McpConfig | undefined {
  const { MCP_PUBLIC_URL, MCP_SECRET, MCP_REDIRECT_HOSTS } = env;
  if (!MCP_PUBLIC_URL) return undefined;

  const url = URL.canParse(MCP_PUBLIC_URL) ? new URL(MCP_PUBLIC_URL) : undefined;
  const isOrigin = url && [url.origin, `${url.origin}/`].includes(MCP_PUBLIC_URL);
  if (!isOrigin || !(url.protocol === "https:" || isLoopbackUrl(url))) {
    throw new Error(
      "MCP_PUBLIC_URL must be an https address without a path (http only for localhost)",
    );
  }
  if (!MCP_SECRET || MCP_SECRET.length < 32) {
    throw new Error("MCP_PUBLIC_URL needs an MCP_SECRET of at least 32 characters");
  }
  return {
    publicUrl: url.origin,
    secret: MCP_SECRET,
    redirectHosts: (MCP_REDIRECT_HOSTS || "claude.ai,claude.com,chatgpt.com")
      .split(",")
      .map((host) => host.trim().toLowerCase()),
  };
}
export const MCP_CONFIG = parseMcpConfig(process.env);

// The application log, written by the process manager (PM2) in production and by `make start-be` locally.
// Relative paths resolve against the working directory, which is the app folder under PM2.
export const LOG_FILE_PATH = process.env.LOG_FILE_PATH || "app.log";
// The log of the cron tasks (`src/tasks/`): the crontab appends their output to `cron.log`
// in the folder of the application log (see deployment/README.md).
export const CRON_LOG_FILE_PATH = path.join(path.dirname(LOG_FILE_PATH), "cron.log");
// Database
export const DB_PATH = getRequired("DB_PATH");
// Email
export const APP_MAIL_USER = getRequired("APP_MAIL_USER");
export const APP_MAIL_PASSWORD = getRequired("APP_MAIL_PASSWORD");
export const APP_MAIL_HOST = getRequired("APP_MAIL_HOST");
// this is the email to contact the owner by
export const OWNER_EMAIL = getRequired("OWNER_EMAIL");
// this is the email to contact the technical support by, it also receives backup failures
export const TECH_EMAIL = getRequired("TECH_EMAIL");
export const APP_MAIL_FROM = getRequired("APP_MAIL_FROM");
export const APP_MAIL_INVOICE_FROM = getRequired("APP_MAIL_INVOICE_FROM");
export const APP_MAIL_PORT = parseInt(getRequired("APP_MAIL_PORT"));
export const APP_MAIL_PAGE_URL = getRequired("APP_MAIL_PAGE_URL");
// this is the PDF/document content
export const COMPANY_NAME = getRequired("VITE_COMPANY_NAME");
export const COMPANY_STREET_AND_NUMBER = getRequired("VITE_COMPANY_STREET_AND_NUMBER");
export const COMPANY_POSTAL_CODE = getRequired("VITE_COMPANY_POSTAL_CODE");
export const COMPANY_CITY = getRequired("VITE_COMPANY_CITY");
export const COMPANY_POSTAL_CODE_AND_CITY = `${COMPANY_POSTAL_CODE} ${COMPANY_CITY}`;
export const COMPANY_VAT_CODE = getRequired("VITE_COMPANY_VAT_CODE");
export const COMPANY_TAX_CODE = getRequired("VITE_COMPANY_TAX_CODE");
export const COMPANY_PHONE = getRequired("VITE_COMPANY_PHONE");
export const COMPANY_MOBILE_PHONE = getRequired("VITE_COMPANY_MOBILE_PHONE");
export const COMPANY_EMAIL = getRequired("VITE_COMPANY_EMAIL");
export const COMPANY_HOMEPAGE = getRequired("VITE_COMPANY_HOMEPAGE");
export const COMPANY_BANK_NAME = getRequired("VITE_COMPANY_BANK_NAME");
export const COMPANY_IBAN = getRequired("VITE_COMPANY_IBAN");
export const COMPANY_BIC = getRequired("VITE_COMPANY_BIC");
