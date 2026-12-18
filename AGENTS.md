# AGENTS.md

This file provides guidance to AI agents when working with code in this repository.

Keep this file updated when new patterns emerge.

## Project Overview

Full-stack business management application for a specific scaffolding rental company.
Backend: Node.js/Express/TypeORM/SQLite.
Frontend: Vue 3/TypeScript/Vite/PrimeVue/TailwindCSS.

## Tooling Conventions

**npm run** is only for the classic per-package commands: `dev`, `build`, `test`, `lint`, `format`.
They stay in `package.json` because CI, editors, and developers expect them there.

Everything else goes in a **Makefile**:

- Root `Makefile`: commands spanning packages (`*-all`), multi-step commands (deployment), and project-specific dev commands (`start-be`, `test-e2e-dev`)
- Package `Makefile` (e.g. `backend/Makefile`): package-specific commands

When updating dependencies, keep PrimeVue on version 4, `@primeuix/themes` on 2 and `primeicons` on 7 (see `frontend/README.md` for why).

## Documentation

- `README.md`: short overview for people new to the repository (what the app does, quick start, links); keep it short
- `DEVELOPMENT.md`: developer setup, operating systems, running, configuration, logging, testing and building
- `backend/README.md`: scheduled tasks, e-invoices, scripts and database migrations
- `frontend/README.md`: frontend notes, e.g. the PrimeVue version
- `deployment/README.md`: server, deployment, UAT and operations

## Commands

Run `make help` (in the root or `backend/`) to list all Make targets.

```bash
make install-all      # Install dependencies of root, backend, and frontend
make build-all        # Production build of backend and frontend
make test-all         # Backend, frontend, and e2e tests
make lint-all         # Lint root, backend, and frontend (also: make format-all)
npm run test:e2e      # Playwright tests against an isolated test database
make test-e2e-dev     # Playwright with UI against the running dev instance on :3001
cd backend && npx vitest run src/tests/someFile.test.ts  # Single backend test file
```

In `backend/` and `frontend/`, `npm run test` includes linting (and type checking in the frontend), `npm run format` auto-fixes ESLint and Prettier issues.
The root `npm run lint` covers the e2e tests in `tests/`, `playwright.config.ts` and the scripts in `deployment/`.
Backend Make targets: `db-seed`, `db-seed-overwrite`, `db-create-migration NAME=<name>`, `db-migrate`, `generate-pdf-snapshots`, and `task-*` to run a cron task locally.

`npm run test:e2e` uses `.env.test` and regenerates `backend/test.db` from seed data before each run.

`make start-be` also appends the backend output to `backend/dev.log` (`DEV_LOG_FILE` in the root Makefile), which must match `LOG_FILE_PATH` in `.env.development`.
In production PM2 writes the log file instead.
Likewise the backend `task-*` targets append to `backend/cron.log` (`DEV_CRON_LOG_FILE` in `backend/Makefile`), like the crontab in production: the backend reads `cron.log` from the folder of `LOG_FILE_PATH`.

## Tests

- Use the shared helpers: `backend/src/tests/` (`api-utils.ts`, `db.ts`, `factories.ts`), `frontend/src/__tests__/helpers/mocks.ts` and `tests/e2e/helpers.ts`.
- Backend tests load the migrations from the source code, so they need no build first.
- `entities-match-migrations.test.ts` fails when the schema the migrations create differs from the entities, when a table is not `STRICT`, or when a table with timestamps lacks its `updated_at` trigger.
- The PDF snapshot tests render the defaults of the document factories, so changing them requires new snapshots (`make generate-pdf-snapshots`).

## Architecture

### Request Flow

Frontend (Vue SPA on :5173) → Vite proxy `/api` → Backend (Express on :3001) → SQLite via TypeORM

In production, the frontend build is copied into `backend/dist/static/` and served by the backend.

### Backend Structure (`backend/src/`)

- `index.ts` — HTTP/HTTPS server setup
- `main.ts` — Express app, middleware wiring, route mounting
- `config.ts` — All config loaded from `.env` file (see `CONFIG_PATH` env var)
- `authorization.ts` — Basic Auth middleware + permission system with 4 business roles (Admin, Partner, Invoicing, Employee), the optional system administrator and the optional read-only user (`readOnlyGuard`)
- `db/dataSource.ts` — TypeORM SQLite datasource; entities in `db/entities/`
- `routes/` — Express routers per domain: `clients.ts`, `articles.ts`, `users.ts`, `logs.ts`, `fail2ban.ts`, `orders/`, `documents/`
- `routes/logs.ts` — `GET /api/logs` serves the application log file (`LOG_FILE_PATH`) and the cron log (`cron.log` next to it) merged by time with `combineLogs` (`helpers/combineLogs.ts`, which tags the cron lines `[cron]`), or only one of them with `source=app` / `source=cron`, as plain text, filtered by the pure `filterLog` in `helpers/logFilter.ts` (level, grep, exclude, ignoreCase, context, tail)
- `routes/fail2ban.ts` — `GET /api/fail2ban/status` returns the jails, failed logins and current bans from `fail2ban-client` (`getFail2banStatus` in `helpers/fail2ban.ts`, which also reports when fail2ban is not installed or not running), for users with the `LOGS_VIEW` permission
- `routes/sql.ts` — `POST /api/sql` runs one SQL statement that returns rows on a separate read-only connection (`runReadOnlyQuery` in `helpers/sqlQuery.ts`, at most `MAX_SQL_ROWS`), for users with the `DATABASE_QUERY` permission
- `routes/database.ts` — `GET /api/database/overview` returns the row count and newest `created_at` of each major entity, for users with the `DATABASE_QUERY` permission
- `schemas/` — zod schemas for request bodies, query and route parameters, applied with the `validateRequest` middleware
- `pdf/` — PDFKit-based PDF generation (invoice, offer, reminder)
- `services/` — `email.ts` (Nodemailer), `dropbox.ts` (cloud backup)
- `tasks/` — Standalone cron job scripts: `backup/`, `overdue_email/`, `prepared_orders_mail/`
- `migrations/` — TypeORM migrations, written by hand (`make db-create-migration` creates an empty one, never use `migration:generate`): create tables `STRICT`, also when rebuilding one, and declare every constraint and index in the entities too (see "Migrations" in `backend/README.md`)

Path alias: `@/*` → `src/*` (both frontend and backend).
The frontend aliases `@/global/*` to `backend/src/global/*`.

### Frontend Structure (`frontend/src/`)

- `main.ts` — App entry, PrimeVue + Pinia setup
- `router.ts` — Vue Router; all routes require auth
- `store.ts` — Pinia stores
- `backendClient.ts` — Axios instance with Basic Auth headers
- `views/` — 9 page components (ClientList, Client, OrderList, Order, DocumentList, Document, Article, Reporting, Debug)
- `views/DebugView.vue` — `/debug` page (only with `DEBUG_PAGE_VIEW`) with the tabs "Logs" (`components/debug/DebugLogs.vue`), "fail2ban" (`components/debug/Fail2banOverview.vue`), both only with `LOGS_VIEW`, "Datenbank" (`components/debug/DatabaseOverview.vue`) and "SQL" (`components/debug/SqlQuery.vue`), the last two only with `DATABASE_QUERY`; the `NavigationBar` shows its menu item to users with `DEBUG_PAGE_VIEW`
- `components/` — UI components organized by domain (documents/, orders/, articles/, debug/, NavigationBar)
- `composables/` — Reusable Vue composables
- `helpers/` — Utility functions

### Database Entities

SQLite via TypeORM.
The core business flow is: Client → Order → Offer / Invoice / OverdueNotice.
Each of those can produce a corresponding Document (the PDF-ready snapshot).

#### `Client`

A customer of the scaffolding company with standard contact and address data.
Has many Orders.

#### `Order`

The central work unit representing a scaffolding job for a client.
Has a title, description, and status lifecycle: `Angebot` → `Vorbereitung` → `Fertig` → `Abgebaut` (optionally `Gesperrt`).
Carries optional Skonto (early-payment discount) settings that are inherited by Invoices.

An Order can have multiple Offers, Invoices and OverdueNotices.

#### `Article`

A reusable price-list entry (product/service template) used as the source when building line items on Offers and Invoices.
Has a `kind`: `Artikel` (billable line item) or `Hinweis` (text-only heading/note).
Item data is **copied** into the Offer/Invoice at the time of selection — not linked.

#### `Offer`

A price quote on an Order (many-to-one).
Tracks status (`-` / `Ausgestellt` / `Bestätigt` / `Abgelehnt`), validity dates, and a list of line items (**OfferItems**).

#### `Invoice`

A billing record on an Order.
One Order can have multiple partial invoices.
Tracks payment status (`-` / `Ausstehend` / `Bezahlt` / `Gemahnt`), a payment target date, and `service_dates` (the rental period being billed).
Contains a list of line items (**InvoiceItems**).

#### `OverdueNotice`

A payment reminder on an Order that references one or more issued InvoiceDocuments.
Has a `notice_level` (`1. Mahnung` / `Letzte Mahnung`), its own payment status, a flat `notice_costs` fee, and an optional `default_interest` percentage.

#### Documents (`OfferDocument`, `InvoiceDocument`, `OverdueNoticeDocument`)

Immutable PDF snapshots created when a document is issued.
Client and order data is **duplicated** into the document at creation time so it remains historically accurate even if the source records are later edited.
Each document type mirrors the data of its source entity (Offer / Invoice / OverdueNotice) and contains a snapshot of its line items.

### Authorization

The roles are documented in "Roles" in `README.md`; update it when permissions change.

- **Admin** and **Partner** have full access to the business data, but not to the debug tools
- **Invoicing** can manage documents and update orders but not edit clients/articles
- **Employee** is read-only
- The optional **system administrator** (`USER_SYSADMIN_NAME` / `USER_SYSADMIN_PASSWORD`) has every permission
- Only the system administrator and the read-only user have the debug endpoint permissions `LOGS_VIEW` (`/api/logs`, `/api/fail2ban`) and `DATABASE_QUERY` (`/api/sql`, `/api/database`)
- Only the system administrator has `DEBUG_PAGE_VIEW`, which only the frontend checks, to show the debug page

Users and passwords are configured via environment variables.

Basic Auth has no logout, so the logout button in the `NavigationBar` calls `POST /api/users/logout`, which sets the session cookie `logged_out`, and reloads the page.
`logoutChallenge` (`helpers/middleware.ts`) then rejects that page load (not the API requests) once with a 401 and removes the cookie, so the browser drops the stored credentials and asks for new ones.
Its rejection is logged with the user `logged-out`, so fail2ban does not count it as a failed login.
Playwright answers every login prompt with the `httpCredentials` of its config, also in `browser.newContext()`, so `tests/e2e/logout.spec.ts` passes `httpCredentials: undefined` and logs in through credentials in the URL.

The app itself does not limit failed logins: fail2ban on the server blocks IP addresses after too many (see "fail2ban" in `deployment/README.md`).
Its filter (`deployment/fail2ban/filter.d/scaffolding.conf`) matches the request log lines of rejected logins (user `invalid-credentials`, status 401).
A second filter (`scaffolding-scanner.conf`) matches requests without credentials (user `-`) for paths the app never serves but vulnerability scanners probe (`.php`, `/.env`, `/.git`, ...), and requests for absolute URLs.
A change of the request log format needs a change in both; `fail2ban.test.ts` checks them against real log lines.
Every deployment links `deployment/fail2ban/jail.local` and each file in its `filter.d` into `/etc/fail2ban` (`fail2ban-link` in `deployment/Makefile`), so a new filter needs no step on the server.
With `USE_HTTPS`, plain HTTP requests are redirected to HTTPS, except the public health and ACME endpoints.
`crossSiteRequestGuard` (`helpers/middleware.ts`) rejects requests other than GET, HEAD and OPTIONS that another website started (`Sec-Fetch-Site`, or else `Origin`), because browsers attach cached Basic Auth credentials to cross-site form submissions.
The app is same-origin only, so there is no CORS middleware.

An optional read-only user (`READONLY_USERNAME` / `READONLY_PASSWORD`) is an API login for AI assistants and developers to read production data, logs and the database.
The global `readOnlyGuard` allows it only GET and HEAD requests and the endpoints in `READ_ONLY_ALLOWED_ENDPOINTS` (`authorization.ts`).
Rules for every endpoint:

- A GET endpoint must never change data (nor send emails or upload files).
- An endpoint with another method that only reads data (e.g. `POST /api/documents/pdf-download`) must be added to `READ_ONLY_ALLOWED_ENDPOINTS`, the counterpart of an `@AllowReadOnly()` decorator, with a comment at its handler.

Read-only credentials belong in `.env.development` and `.env.test`, never in production env files.
The backend tests use the optional logins configured there.

## Environment Configuration

Config loaded from `.env` (or path specified by `CONFIG_PATH`).
Key variables:

- `HTTP_PORT` (default 3001), `USE_HTTPS`, HTTPS cert paths
- `DB_PATH` — SQLite file path
- `STATIC_FILE_ROOT` — served frontend build and PDF logo; startup fails if its images are missing
- `USER_*_NAME` / `USER_*_PASSWORD` — credentials for the 4 business roles and the optional system administrator (`USER_SYSADMIN_*`)
- `READONLY_USERNAME` / `READONLY_PASSWORD` — optional read-only API user for AI assistants
- Both variables of an optional login are set or neither (`parseOptionalUser`), and its name differs from the other users
- `LOG_FILE_PATH` — application log served by `/api/logs` (default `app.log` in the working directory, where PM2 writes it)
- `DROPBOX_*` — Dropbox backup credentials
- `APP_MAIL_*` — SMTP email config
- `VITE_COMPANY_*` — Company branding used in PDFs and frontend

Development env file: `.env.development`
Playwright e2e test env file: `.env.test`

## Style

### Language

The app UI is in German — all user-facing strings (labels, button text, toast messages, error messages, placeholder text) are and must remain German.
All code must be in English: variable names, function names, comments, type names, test data values, commit messages, and any other non-user-facing identifiers.
In tests, UI selector strings (e.g. `getByRole("button", { name: "Speichern" })`) must match the German app text and are the only acceptable exception.

### Logging

- Log with `logInfo`, `logWarn` and `logError` from `helpers/logging.ts`, never with `console.log` or a level in the message text (e.g. `"Error: ..."`).
  Pass a caught error as the second argument of `logWarn` / `logError`: it is logged with its stack trace, cause and properties.
- Every line starts with the ISO timestamp and the padded level (`getLogLevel` parses it), including each line of a multi-line entry, which the `level` filter of `/api/logs` relies on.
  The morgan request logger (`requestLogger` in `helpers/middleware.ts`) writes the same prefix, with the level from `getRequestLogLevel`.
- `ERROR` is for failures someone must look at (5xx responses, failed tasks), `WARN` for rejected requests (4xx) and unexpected but handled states (see "Logging" in `DEVELOPMENT.md`).
- Do not log an error and rethrow it: `apiErrorHandler` logs every error that reaches it, with the request.
  Log in a route only to add context the request line lacks (e.g. the IDs of the documents in a request body).
- Entry points (`index.ts`, `tasks/*/task.ts`) call `logUncaughtExceptions()` so that crashes are logged with a level too.

### Error Handling

- Keep try-catch blocks as small as possible — only the operations that can actually throw should be inside.
  This makes error attribution clear and avoids the anti-pattern of thoughtless global try-catch sections with generic handling.

### Data Validation

- Data already in the database should be considered correct.
  SQLite's column types are loose, so where that is not enough we rely on backend validation at write time instead.
- If we find a case where stored data needs to be correct but the write path lacks validation for it, add the missing validation there rather than re-checking or type-guarding the value every time it is read.
- Request bodies, query and route parameters are parsed with zod schemas from `schemas/` via the `validateRequest` middleware (`helpers/validateRequest.ts`).
  Use `validateParam` with `router.param` for a parameter shared by a whole router (e.g. numeric sub-order IDs), and `parsePayload` for input outside the parsed body (e.g. multipart form fields).
  Body schemas are strict: unknown fields are rejected with `INVALID_PAYLOAD`, except the server-managed `id`, `created_at` and `updated_at`, which are accepted and dropped because the frontend sends entities back as it received them.
  A schema can report a more specific error code through `params.errorCode` of a custom check (e.g. `isoDate` reports `INVALID_DATE`).
  Handlers use the parsed values (e.g. numbers and booleans in the query) through the `Payload<typeof schema>` types, never the raw request.
  Checks that need stored data or span several fields (e.g. reverse-charge VAT ID, item units on partial updates) stay in the route after the schema.
  The frontend sends only the fields an endpoint accepts, not its UI state or loaded relations.
- Stored strings are never blank: a missing value is stored as `null`.
  The API rejects empty or whitespace-only strings in request bodies (`BLANK_STRING`): body schemas use `text` / `optionalText` from `schemas/common.ts` instead of `z.string()`, which `tests/schemas.test.ts` enforces.
  Code reading the data must not trim or check for empty strings.

### Dates and Timestamps

- Business dates (e.g. `invoice_date`, `offer_date`, `service_dates`) are calendar dates without time or timezone, stored and sent as `YYYY-MM-DD` strings.
  The API rejects anything else.
- Timestamps are only the database-managed `created_at` / `updated_at` columns, stored as Unix seconds (`unixepoch('subsec')` defaults and the `updated_at` triggers); the API never stores timestamps sent by a client.
  The `_at` suffix is reserved for them.
- Calendar dates refer to German local time: use `getBusinessDate()` in the backend for "today" and `formatDateToIsoString` in the frontend (never `toISOString`, which converts to UTC and can shift the day).

### Git Branches

- Branch names must describe the change so a human understands them at a glance, e.g. `ci/deploy-workflow` or `fix/invoice-date-format`.
- This applies especially to cloud and other automated sessions: do not use generated or random names (e.g. `claude/youthful-newton-9kfl2j`).
  If a session assigns such a name, create a descriptive branch for the work instead.

### Markdown / Documentation

- Use one sentence per line in prose paragraphs (applies to this file and any other markdown docs in this repo).
- This file is only for agents: the READMEs are for humans and must not refer to it, so put anything humans need there instead.

## CI (GitHub Actions)

Jobs install npm dependencies through the composite action `.github/actions/install-dependencies`.
It reads the Node.js version from `.tool-versions`, caches the `node_modules` folders of the given packages, keyed on the Node.js version and their `package.json` and `package-lock.json` files, and skips `npm ci` on a cache hit.
The `deploy` job deliberately does not use it: production builds always start from a fresh `npm ci`.

## Deployment

See `deployment/README.md`.
The app runs under PM2 on a manually managed server and is deployed via the manually started `deploy` GitHub Actions workflow or the root `deploy-*` Makefile targets.
Both paths use the same root Makefile targets, which run the targets in `deployment/Makefile` on the server, so change deployment steps there.
The PNGs in `frontend/public/` are placeholders: production builds leave them out and the backend refuses to start without them.
When updating Node.js, change every place listed in "Updating Node.js" in `deployment/README.md` and tell the user about the server steps there: the server must be updated before the next deployment.

**IMPORTANT: Never run deployment commands.**
Do not run the `deploy-*` or `uat-*` Makefile targets, the targets in `deployment/Makefile`, `scp` transfers, or SSH commands targeting the server.
Deployment must always be done manually by the user.

## AI Agent Instructions

- Plans should not include manual testing steps.
  Verification sections should only reference automated tests (unit, e2e).

- **CRITICAL: Never touch or read production environment files.**
  Never read, open, inspect, edit, or touch any production environment files in this repository (such as `.env.production` or any file containing production environment configurations).
  These files contain sensitive production secrets and credentials and must remain strictly untouched and unread by agents under all circumstances.

- **Never read or write gitignored files without approval.**
  This includes local configuration and environment files (`.env`, `deployment/production/`, `.envrc`) and any other file listed in `.gitignore`.
  These may contain secrets or configuration that must not be accessed or modified by an agent unless the user explicitly approved it.

- **The local setup must work on macOS and on Linux, including WSL on Windows** (see "Operating systems" in `DEVELOPMENT.md`).
  Do not hard-code absolute paths of tools or files (e.g. `/usr/bin/curl`, `/tmp/...`); put local files in the package folder and add them to `.gitignore`.
  Spawn Node.js with `process.execPath`, not `'node'`.
  Never override `PATH` as a make variable (e.g. `make foo PATH=bar`): make passes it to the recipes as their search path.
