# Backend

Common commands are listed in the root `DEVELOPMENT.md`, all Make targets via `make help`.
Local commands use the root `.env.development`.
Users and their passwords for the basic auth are defined there too.

## Tasks

Besides the server, the backend contains tasks that run as cron jobs (see `deployment/README.md`).
Run them locally with the `make task-*` targets.

To use different configuration values while working on a task (e.g. to send a real email), override them with environment variables, for example via [direnv](https://direnv.net/).

## Dropbox

The backups and the attachments of orders are stored in Dropbox.
This needs a Dropbox app and its `DROPBOX_CLIENT_ID`, `DROPBOX_CLIENT_SECRET` and `DROPBOX_REFRESH_TOKEN` in the [configuration](../DEVELOPMENT.md#configuration).
[Get a Dropbox refresh token](https://gist.github.com/fr-ser/bf34fdc2ca83a05618d12080d059d0cb) describes how to set up the Dropbox app and get these values.
The app needs all permissions listed there.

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

Migrations are written by hand.
To create an empty one, give it a descriptive name:

```bash
make db-create-migration NAME=update-post-table
```

Write the SQL in the new file in `src/migrations/`, run `npm run format`, and commit it together with the entity change.

We do not generate migrations from the entities with TypeORM's `migration:generate`:

- SQLite cannot change most columns in place, so TypeORM rebuilds the table, and its rebuilt tables are never `STRICT`.
- The migrations name constraints and indexes by hand (e.g. `FK_order_id`), so TypeORM would rebuild every table to rename them.

When a migration rebuilds a table, create the new table with `STRICT` and copy the rows into it.

Every table with timestamps has a trigger (`<table>_update_updated_at`) that sets `updated_at` on each update.
A table rebuild loses the trigger, so create it again.

The test `src/tests/migrations/entities-match-migrations.test.ts` compares the schema the migrations create with the one the entities describe, ignoring the names of constraints and indexes.
It fails when an entity changes without a migration, or a migration without the entity.
It also checks that the migrations create `STRICT` tables and keep the `updated_at` triggers.

To run pending migrations against the development database:

```bash
make db-migrate
```

For deployed environments see `deployment/README.md`.
