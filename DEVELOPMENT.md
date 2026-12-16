# Development

## Prerequisites

Make sure you have the following installed:

- [Node.js](https://nodejs.org/), in the version from `.tool-versions` (recommended via [asdf](https://asdf-vm.com), which picks it up automatically)
- npm, which comes with Node.js
- [Make](https://www.gnu.org/software/make/)

### Operating systems

The project is developed on macOS and Linux.
macOS works with its preinstalled `make` and shell tools.
Its file system ignores the case of file names, so an import whose case does not match the file name works locally but fails in CI on Linux.

On Windows, use [WSL 2](https://learn.microsoft.com/windows/wsl/install), not Windows itself: the Makefiles and `package.json` scripts need a POSIX shell.
WSL is not tested.

In WSL:

- Clone the repository inside WSL (e.g. in your home folder), not under `/mnt/c/`.
  On the Windows drive installs and builds are slow, and the dev servers often miss file changes made by Windows editors.
- Install Node.js inside WSL and check that `which node` does not point to a Windows installation.
- Do not share `node_modules` between Windows and WSL: some dependencies install platform-specific binaries.
- After `make install-all`, install the system libraries that Chromium needs for the e2e tests once: `sudo npx playwright install-deps chromium`.
  The same applies to other Linux machines.
- If the browser on Windows cannot reach the frontend, start it with `cd frontend && npm run dev -- --host`.
- `make test-e2e-dev` opens a window, which needs WSLg (Windows 11); without it see [Testing](#testing).

The repository's `.gitattributes` checks out text files with LF line endings on every platform.
A clone made before that rule existed, with Git for Windows and its default `core.autocrlf=true`, may still have CRLF line endings; clone it again.

## Project structure

```txt
.
├── backend/      # Backend service (API, database, PDFs, scheduled tasks)
│   ├── src/      # Backend source code
│   └── Makefile  # Backend-specific commands
├── frontend/     # Frontend service (UI application)
│   └── src/      # Frontend source code
├── tests/e2e/    # Playwright e2e tests
├── deployment/   # Scripts and docs for the server
└── Makefile      # Top-level commands (orchestrates backend & frontend)
```

## Makefile help

You can always see available commands by running:

```bash
make help
```

`make help` in `backend/` lists the backend commands.

## Installation

Install all dependencies for backend and frontend, including the Chromium build used by the Playwright e2e tests:

```bash
make install-all
```

Run it again after an update of `@playwright/test`, since every Playwright version expects its own browser build.

## Running the project

On first run, create a local database with seed data:

```bash
cd backend && make db-seed
```

Then run the following commands in separate terminals:

- Start backend: `make start-be`
- Start frontend: `make start-fe`

Now open the URL shown by the frontend command.

The login credentials are the `USER_*` values in `.env.development`, one per role (see [Roles](README.md#roles)).
`USER_SYSADMIN_*` is the only login that sees the debug page; `READONLY_*` is the API user for AI assistants that may only read data.
`make start-be` also writes the backend output to `backend/dev.log`, which the hidden debug page and `/api/logs` show (see [`deployment/README.md`](deployment/README.md#logs-and-data-without-ssh)).

## Configuration

The backend reads its configuration from the `.env` file in its working directory, or from the file in `CONFIG_PATH` (e.g. `CONFIG_PATH=../.env.development` for the local commands).
The frontend build reads the `VITE_*` variables from the same file and builds them into the code, so changing them needs a new build (see [Environment](deployment/README.md#environment) for the production files).
`.env.development` (local development and backend tests) and `.env.test` (e2e tests) contain every variable with values for local use.

The app does not start if a required variable is missing.

| Variable                                                                                       | Required         | Purpose                                                                                                               |
| ---------------------------------------------------------------------------------------------- | ---------------- | --------------------------------------------------------------------------------------------------------------------- |
| `HTTP_PORT`                                                                                    | no (`3001`)      | Port of the HTTP server                                                                                               |
| `USE_HTTPS`                                                                                    | no (`false`)     | `true` serves HTTPS and redirects HTTP requests to it                                                                 |
| `HTTPS_PORT`, `HTTPS_KEY_PATH`, `HTTPS_CERT_PATH`, `HTTPS_CA_PATH`                             | with `USE_HTTPS` | Port, private key, certificate and certificate chain of the HTTPS server                                              |
| `STATIC_FILE_ROOT`                                                                             | no (`static`)    | Folder of the frontend build and of the logo and favicon (see [Images](deployment/README.md#images-logo-and-favicon)) |
| `DB_PATH`                                                                                      | yes              | SQLite database file                                                                                                  |
| `LOG_FILE_PATH`                                                                                | no (`app.log`)   | Application log that the debug tools show; the cron log is `cron.log` in the same folder                              |
| `DROPBOX_CLIENT_ID`, `DROPBOX_CLIENT_SECRET`, `DROPBOX_REFRESH_TOKEN`                          | yes              | Dropbox app for the backups and the order attachments                                                                 |
| `APP_MAIL_HOST`, `APP_MAIL_PORT`, `APP_MAIL_USER`, `APP_MAIL_PASSWORD`                         | yes              | SMTP server that sends all emails                                                                                     |
| `APP_MAIL_FROM`                                                                                | yes              | Sender of the emails of the scheduled tasks                                                                           |
| `APP_MAIL_INVOICE_FROM`                                                                        | yes              | Sender of the documents sent to clients                                                                               |
| `APP_MAIL_PAGE_URL`                                                                            | yes              | Address of the app, linked in the emails of the scheduled tasks                                                       |
| `OWNER_EMAIL`                                                                                  | yes              | Receives the emails about overdue invoices and prepared orders                                                        |
| `TECH_EMAIL`                                                                                   | yes              | Receives failed backups                                                                                               |
| `USER_ADMIN_*`, `USER_PARTNER_*`, `USER_INVOICING_*`, `USER_EMPLOYEE_*` (`_NAME`, `_PASSWORD`) | yes              | Logins of the business roles (see [Roles](README.md#roles))                                                           |
| `USER_SYSADMIN_NAME`, `USER_SYSADMIN_PASSWORD`                                                 | no               | Login of the system administrator, the only one with the debug page                                                   |
| `READONLY_USERNAME`, `READONLY_PASSWORD`                                                       | no               | Read-only API login for AI assistants and developers                                                                  |
| `VITE_COMPANY_*`                                                                               | yes              | Company name, address, contact, tax and bank details for the documents, emails and the menu bar                       |
| `VITE_UAT`                                                                                     | no               | `true` shows the UAT banner; set by the UAT build (`make uat-deploy`), not in the `.env`                              |

All login names must differ from each other.
The optional logins are only enabled if both of their variables are set; setting only one of them stops the app from starting.
Without `USER_SYSADMIN_*` nobody can open the debug page, as the business roles have no access to the debug tools.
To change a variable on the server, edit `~/apps/scaffolding/.env` and restart the app with `pm2 restart scaffolding` (a `VITE_*` variable also needs a new deployment, see [Environment](deployment/README.md#environment)).

## Logging

The backend logs with `logInfo`, `logWarn` and `logError` from `backend/src/helpers/logging.ts`.
Every line starts with the UTC timestamp and the level, padded to the same width:

```txt
2026-01-01T10:00:00.000Z INFO  127.0.0.1 https example.com admin GET /api/clients 200 4738 - 15 ms
2026-01-01T10:00:01.000Z WARN  ENTITY_NOT_FOUND - Error: ENTITY_NOT_FOUND
2026-01-01T10:00:02.000Z ERROR Unexpected error in GET /api/orders/1/attachments
2026-01-01T10:00:02.000Z ERROR TypeError: fetch failed
2026-01-01T10:00:02.000Z ERROR     at getFilesInFolder (/root/apps/scaffolding/src/services/dropbox.ts:16:21)
```

- `ERROR` is for failures someone must look at, e.g. a 500 response or a failed cron task.
- `WARN` is for rejected requests (4xx) and unexpected states the app handles.
- Everything else is `INFO`.

Requests are logged with the level of their response: 5xx is `ERROR`, 4xx and requests the client cancelled are `WARN`.
The 401 that asks a browser for the login on its first request is `INFO`, only a 401 for wrong credentials is `WARN`.

An error passed to `logWarn` or `logError` is logged with its stack trace, cause and properties.
Multi-line entries like these repeat the timestamp and level on every line, so the level filter of the [log endpoint](deployment/README.md#log-endpoint) keeps the whole entry.
A route does not need to log an error it throws: the error handler logs it together with the method and URL of the request.
A crash of the app or a cron task is logged as `ERROR` before it exits.

## Build for production

Build backend and frontend assets:

```bash
make build-all
```

## Testing

Run tests across the entire project: `make test-all`

The e2e tests live in the root workspace:

- `npm run test:e2e` runs them against an isolated test database, regenerated from seed data for each run
- `make test-e2e-dev` runs them with a UI against the running development instance on port 3001
  (on WSL without WSLg: `make test-e2e-dev PLAYWRIGHT_UI_ARGS=--ui-host=0.0.0.0`, then open the printed URL in a browser)
