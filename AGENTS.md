# AGENTS.md

This file provides guidance to AI agents when working with code in this repository.

## Maintaining this file

This file holds conventions, rules and pitfalls that are not obvious from the code, so it rarely needs to change.
Update it only when a convention or rule changes, not for a new feature, endpoint, component or option.

- Do not list files, endpoints, components, tabs, permissions per endpoint, query parameters or environment variables: the code and the READMEs show them, and such lists go stale with every feature.
- Describe how a feature works and how to operate it in the READMEs (see "Documentation"), and explain non-obvious code in a comment next to it.
- Name a file here only to point to where a pattern lives, not to describe what it contains.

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

- `README.md`: short overview for people new to the repository (what the app does, quick start, roles, links) and the business rules, e.g. how positions are calculated; keep it short and do not spread business rules over the package READMEs
- `DEVELOPMENT.md`: developer setup, operating systems, running, configuration, logging, testing and building
- `backend/README.md`: scheduled tasks, Dropbox, e-invoices, scripts and database migrations
- `frontend/README.md`: frontend notes, e.g. the translations, the forms and the PrimeVue version
- `deployment/README.md`: server, deployment, UAT and operations, including the debug endpoints, the debug page and fail2ban
- `docs/decisions.md`: architecture decision records; add new decisions there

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

## Tests

- Use the shared helpers: `backend/src/tests/` (`api-utils.ts`, `db.ts`, `factories.ts`), `frontend/src/__tests__/helpers/mocks.ts` and `tests/e2e/helpers.ts`.
- Backend tests load the migrations from the source code, so they need no build first.
- `entities-match-migrations.test.ts` checks that the migrations and the entities describe the same schema (see "Migrations" in `backend/README.md`).
- The PDF snapshot tests render the defaults of the document factories, so changing them requires new snapshots (`make generate-pdf-snapshots`).

## Architecture

Frontend (Vue SPA on :5173) → Vite proxy `/api` → Backend (Express on :3001) → SQLite via TypeORM.
In production, the frontend build is copied into `backend/dist/static/` and served by the backend.

Backend (`backend/src/`): `main.ts` wires the Express app, `config.ts` reads all configuration from the `.env` file (or `CONFIG_PATH`), `authorization.ts` holds the roles and permissions, `routes/` has one router per domain, `schemas/` the zod request schemas, `pdf/` the PDFKit documents, `services/` email and Dropbox, and `tasks/` the standalone cron scripts.
Frontend (`frontend/src/`): `views/` has the pages, `components/` is organized by domain, `backendClient.ts` is the Axios instance with the Basic Auth headers.

Path alias: `@/*` → `src/*` (both frontend and backend).
The frontend aliases `@/global/*` to `backend/src/global/*`, for code shared with the backend.

### Domain

The core business flow is: Client → Order → Offer / Invoice / OverdueNotice.

- An **Order** is the central work unit: a scaffolding job for a client, with a status lifecycle `Angebot` → `Vorbereitung` → `Fertig` → `Abgebaut` (optionally `Gesperrt`).
  It can have several Offers, Invoices (partial invoices) and OverdueNotices.
- An **Article** is a price-list entry used as the template for line items.
  Its data is **copied** into the Offer or Invoice when selected, not linked.
- An **OverdueNotice** references one or more issued InvoiceDocuments.
- Issuing an Offer, Invoice or OverdueNotice creates an immutable **Document** (`OfferDocument`, `InvoiceDocument`, `OverdueNoticeDocument`), the snapshot the PDF is rendered from.
  Client and order data is **duplicated** into it, so it stays historically accurate when the source records change.

### Migrations

Migrations in `backend/src/migrations/` are written by hand (`make db-create-migration NAME=<name>` creates an empty one); never use TypeORM's `migration:generate`.
Create tables `STRICT`, also when rebuilding one, and declare every constraint and index in the entities too (see "Migrations" in `backend/README.md`).

### Authorization

Every user logs in with HTTP Basic Auth; users and passwords are configured via environment variables.
The roles and what they may do are documented in "Roles" in `README.md`: update it when permissions change.
The debug tools (logs, database queries, debug page) are for running the app, not for the business, so the business roles do not get their permissions.

The optional diagnostics user (`DIAGNOSTICS_*`) is a technical API login for developers and coding agents to investigate problems in production.
The global `diagnosticsGuard` (`authorization.ts`) allows it only the `DIAGNOSTICS_ENDPOINTS`: what the MCP tools do not offer, such as the logs and attachments (ADR-012).
Rules for every endpoint:

- A GET endpoint must never change data (nor send emails or upload files).
- Add an endpoint to `DIAGNOSTICS_ENDPOINTS` only if it changes nothing and no MCP tool offers its data, with a comment at its handler if its method is not GET.
  When a new MCP tool offers the data of a listed endpoint, remove the endpoint from the list.

AI assistants of the users connect over MCP (`backend/src/assistants/`), with tokens of their own instead of the Basic Auth.
Every MCP request is a POST that `diagnosticsGuard` does not see, so a tool that changes data must be registered through `addWriteTools`: it then exists only for assistants whose user allowed changes when connecting them.
Every tool must check the same permission as the API endpoint with the same data.
SQL queries are only for the system administrator, on the debug page and as the tool `query_database`, so that no other login reads every table (ADR-013).
No tool may delete records or send emails, so these stay with the user; issuing documents is allowed, but a repeated call must not issue a second one.
Queries that the API and the tools share are in `backend/src/queries/`, changes in `backend/src/mutations/`.
A default or rule of a form in the web interface must hold for the tool that creates the same record too.
An assistant knows the business only from the instructions and the tool descriptions, never from the READMEs.
When a business rule, status, default or calculation changes, check whether these texts (`mcpServer.ts`, `writeTools.ts`, `items.ts`) still match and update them in the same change.

The credentials of the diagnostics user belong in `.env.development` and `.env.test` (the backend tests use them), never in production env files.

Security is layered around Basic Auth, so check the comments in `helpers/middleware.ts` before changing requests, responses or the request log:

- The app does not limit failed logins: fail2ban on the server blocks IP addresses based on the request log lines, so a change of the request log format needs a change in the fail2ban filters (`fail2ban.test.ts` checks them).
- Nothing may copy, move, shorten or replace the `app.log` files that fail2ban watches (see "Log Files" in `deployment/README.md`).
- The app is same-origin only: there is no CORS middleware, and cross-site requests that could change data are rejected.

## Style

### Language

The web interface uses vue-i18n: everyone sees German, and an English translation is kept complete but cannot be chosen yet (see "Translations" in `frontend/README.md`).
Every user-facing string of the web interface (labels, button text, toast messages, error messages, placeholder text) is a message in every file of `frontend/src/i18n/locales/`, never a literal in a component.
What the clients of the company receive is not translated and stays a German literal: the documents and their PDFs, the document preview in the web interface, the defaults of the document emails, the automatic rental note, and the emails of the backend.
Stored values (enum values, units) stay German; the web interface shows translated labels for them.
All code must be in English: variable names, function names, comments, type names, test data values, commit messages, and any other non-user-facing identifiers.
In tests, UI selector strings (e.g. `getByRole("button", { name: "Speichern" })`) must match the German app text and are the only acceptable exception.

### Logging

- Log with `logInfo`, `logWarn` and `logError` from `helpers/logging.ts`, never with `console.log` or a level in the message text (e.g. `"Error: ..."`).
  Pass a caught error as the second argument of `logWarn` / `logError`: it is logged with its stack trace, cause and properties.
- Every line starts with the ISO timestamp and the padded level, including each line of a multi-line entry and the request log lines, because the log filters rely on it.
- `ERROR` is for failures someone must look at (5xx responses, failed tasks), `WARN` for rejected requests (4xx) and unexpected but handled states (see "Logging" in `DEVELOPMENT.md`).
- Do not log an error and rethrow it: `apiErrorHandler` logs every error that reaches it, with the request.
  Log in a route only to add context the request line lacks (e.g. the IDs of the documents in a request body).
- Entry points (`index.ts`, `tasks/*/task.ts`) call `logUncaughtExceptions()` so that crashes are logged with a level too.

### Error Handling

- Keep try-catch blocks as small as possible — only the operations that can actually throw should be inside.
  This makes error attribution clear and avoids the anti-pattern of thoughtless global try-catch sections with generic handling.

### Saving Forms

- Wrap every action that creates a record or sends something in `useExclusiveAction` and pass its `isRunning` as `loading` to the button, so that a double click does not run it twice.
- Track the values of every form with `useUnsavedChanges`, and keep new entries with more than a few fields as a draft with `useDraft` (see "Forms" in `frontend/README.md`).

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
- Timestamps are only the database-managed `created_at` / `updated_at` columns, stored as Unix seconds; the API never stores timestamps sent by a client.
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

Jobs install npm dependencies through the composite action `.github/actions/install-dependencies`, which caches the `node_modules` folders.
The `deploy` job deliberately does not use it: production builds always start from a fresh `npm ci`.

## Deployment

See `deployment/README.md`.
The app runs under PM2 on a manually managed server and is deployed via the manually started `deploy` GitHub Actions workflow or the root `deploy-*` Makefile targets.
Both paths use the same root Makefile targets, which run the targets in `deployment/Makefile` on the server, so change deployment steps there.
The PNGs in `frontend/public/` are placeholders: production builds leave them out and the backend refuses to start without them.
When updating Node.js, change every place listed in "Updating Node.js" in `deployment/README.md` and tell the user about the server steps there: the server must be updated before the next deployment.

**IMPORTANT: Deploy only when the user directly asks for it.**
Without such a request, do not start the `deploy` workflow and do not run the `deploy-*` or `uat-*` Makefile targets, the targets in `deployment/Makefile`, `scp` or `rsync` transfers, or SSH commands targeting the server.
A request covers only the deployment it asks for, not later ones.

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
