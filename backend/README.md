# Backend

## Development

Run `make db-seed` to get a local database with some data.
Run `make db-seed-overwrite` to reseed and overwrite existing data.

Run `npm run dev` to start the backend.

Run `npm run test` to run all tests.

### Authorization

The backend uses basic auth and the users and their passwords are defined in the environment file.

## Tasks

The backend contains a "main" service, which is the backend server.

However, there are also "tasks", which are executed as cron jobs in this repository.

### Configuration variables

The required configuration is provided by the `local.env` file.

If, however, for development purposes you want to use different ones (i.e. to send a real email when working on the email task), you can use environment variables.

A very nice tool for that is [direnv](https://direnv.net/).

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

## Migrations

In order to create migrations use the following command:
`CONFIG_PATH=local.env NODE_OPTIONS='--require tsconfig-paths/register' npx typeorm-ts-node-commonjs migration:generate ./src/migrations/update-post-table --dataSource ./src/db/dataSource.ts`.

In order to run migrations use:
`CONFIG_PATH=local.env NODE_OPTIONS='--require tsconfig-paths/register' npx typeorm-ts-node-commonjs migration:run --dataSource ./src/db/dataSource.ts`.
