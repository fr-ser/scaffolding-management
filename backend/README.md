# Backend

Common commands are listed in the root `DEVELOPMENT.md`, all Make targets via `make help`.

## Tasks

Besides the server, the backend contains tasks that run as cron jobs (see `deployment/README.md`).
Run them locally with the `make task-*` targets.

To use different configuration values while working on a task (e.g. to send a real email), override them with environment variables, for example via [direnv](https://direnv.net/).

## Dropbox

The backups and the attachments of orders are stored in Dropbox.
This needs a Dropbox app and its `DROPBOX_CLIENT_ID`, `DROPBOX_CLIENT_SECRET` and `DROPBOX_REFRESH_TOKEN` in the [configuration](../DEVELOPMENT.md#configuration).
[Get a Dropbox refresh token](https://gist.github.com/fr-ser/bf34fdc2ca83a05618d12080d059d0cb) describes how to set up the Dropbox app and get these values.
The app needs all permissions listed there.

## AI assistants

`src/assistants/` has the MCP server for [AI assistants](../README.md#ai-assistants) and the OAuth server they log in with; how to operate it is in [deployment/README.md](../deployment/README.md#ai-assistants-over-mcp).

- Assistants find the login at `/.well-known/`, register themselves and open `/oauth/authorize`, a page of the web interface, where the user logs in as usual and allows the access.
- Nothing is stored for a registration: the client id is the signed registration itself, as anyone may register.
- An access token lasts an hour, and each use of the refresh token replaces it.
  A replaced refresh token that is used again later disconnects the assistant, as somebody may have copied it.
- The table `assistant_connection` has one row per connected assistant, with hashes instead of tokens.
  Every request looks it up, so disconnecting works at once.
- The user chooses on that page whether the assistant may also change data, and only that choice counts, not the scopes the assistant asks for.
  It is stored in the row of the connection; without it, the tools that change data do not exist for the assistant.
- The tools that change data are in `src/assistants/writeTools.ts` and share `src/mutations/` with the API.
- The tools that create a record also return a `deletion_key`, with which the same chat can delete the record for an hour (`src/assistants/deletion.ts`, see ADR-014 in [docs/decisions.md](../docs/decisions.md)).
  The key is a signature, so nothing is stored for it.
- The endpoints for assistants come before the Basic Auth in `src/main.ts`, and their tokens are not accepted anywhere else.

`.env.development` turns it on, so a local assistant can be connected to the running app:

```bash
claude mcp add --transport http scaffolding-local http://localhost:5173/api/mcp
```

Then log in with `/mcp` in Claude Code.

## E-invoices

Individual invoices and newly issued credit notes are generated as ZUGFeRD PDFs.

New credit notes include an invoice reference.
Credit notes before this link was added remain as "visual-only PDFs".

Similarly combined PDFs (batch PDF) are print views rather than e-invoices.

## PDF Test Snapshots

Run `make generate-pdf-snapshots` to regenerate the PDF snapshots used by backend tests.

## One-off Scripts

One-off TypeScript scripts go into `scripts/` with a date-prefixed file name, and are deleted once they are no longer needed.

```bash
cd backend && npm run build && CONFIG_PATH=../.env.development npx ts-node --require tsconfig-paths/register scripts/YYYY-MM-DD-purpose.ts
```

The import of the JSON backup of the old application, which shows how its data corresponds to the current one, is only in the git history:

```bash
git show 4fb35ae:backend/scripts/archive/2025-03-14-json-to-sqlite.ts
```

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

A migration that changes data gets a test in the same folder, which is deleted once production has run the migration.

To run pending migrations against the development database:

```bash
make db-migrate
```

For deployed environments see `deployment/README.md`.
