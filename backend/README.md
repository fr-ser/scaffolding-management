# Backend

Common commands are listed in the root `README.md`, all Make targets via `make help`.
Local commands use the root `.env.development`.
Users and their passwords for the basic auth are defined there too.

## Tasks

Besides the server, the backend contains tasks that run as cron jobs (see `deployment/README.md`).
Run them locally with the `make task-*` targets.

To use different configuration values while working on a task (e.g. to send a real email), override them with environment variables, for example via [direnv](https://direnv.net/).

## E-invoices

Individual invoices and newly issued credit notes are generated as ZUGFeRD PDFs.

New credit notes include an invoice reference.
Credit notes before this link was added remain as "visual-only PDFs".

Similarly combined PDFs (batch PDF) are print views rather than e-invoices.

## PDF Test Snapshots

Run `make generate-pdf-snapshots` to regenerate the PDF snapshots used by backend tests.

## One-off Scripts

One-off TypeScript scripts in the backend context live in `scripts/one-off/` and use date-prefixed file names.

To run one of them:

```bash
cd backend && npm run build && CONFIG_PATH=../.env.development npx ts-node --require tsconfig-paths/register scripts/one-off/YYYY-MM-DD-purpose.ts
```

## Archived Scripts

Scripts in `scripts/archive/` are kept for reference only.
They are excluded from the TypeScript build, so they may no longer match the current entities and do not run without changes.

- `2025-03-14-json-to-sqlite.ts` imported the JSON backup of the old scaffolding application (clients, articles, orders, offers, invoices, overdue notices and their documents) into the database.
  It shows how the business data of the old application corresponds to the current one.
  It relied on the `sub_id` columns of invoices and overdue notices, which were removed once the old application was shut down.

## Migrations

To create a migration (replace `update-post-table` with a descriptive name):

```bash
CONFIG_PATH=../.env.development NODE_OPTIONS='--require tsconfig-paths/register' npx typeorm-ts-node-commonjs migration:generate ./src/migrations/update-post-table --dataSource ./src/db/dataSource.ts
```

To run migrations against the development database:

```bash
CONFIG_PATH=../.env.development NODE_OPTIONS='--require tsconfig-paths/register' npx typeorm-ts-node-commonjs migration:run --dataSource ./src/db/dataSource.ts
```

For deployed environments see `deployment/README.md`.
