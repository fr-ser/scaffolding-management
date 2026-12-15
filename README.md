# Scaffolding Management

This app should provide basic functionalities to manage a very specific scaffolding business.
The functionality basically includes:

- client management
- invoice management (incl. ZUGFeRD e-invoices)

## Development

For most development tasks the `Makefile` can be used. You can run `make` to see the available commands.

### Requirements

The following tools are required to use the development setup

- bash like terminal (Windows is not supported as a development environment - try using WSL if you must use Windows)
- make
- nodejs (use a version manager like [asdf](https://asdf-vm.com/) or manually conform to the version in `.tool-versions`)
- npm

macOS works with its preinstalled `make` and shell tools.
Its file system ignores the case of file names, so an import whose case does not match the file name works locally but fails in CI on Linux.

WSL is the only way to develop on Windows, and it is not tested:

- Clone the repository inside WSL (e.g. in your home folder), not under `/mnt/c/`.
  On the Windows drive installs and builds are slow, and the dev servers often miss file changes made by Windows editors.
- Install Node.js inside WSL and check that `which node` does not point to a Windows installation.
- Do not share `node_modules` between Windows and WSL: some dependencies install platform-specific binaries.
- If the browser on Windows cannot reach the frontend, start it with `cd frontend && npm run dev -- --host`.

### Setup

After the tools above are installed you can run `make install-all` to install all dependencies.
The e2e tests also need the Playwright browser: run `npx playwright install chromium`, or on Linux and WSL `npx playwright install --with-deps chromium` to install its system libraries too.

Then run `cd backend && make db-seed` to create a local database with seed data.

Then run `make start-be` and `make start-fe` in different terminals.
Now you can visit the URL shown in the frontend command to visit the page.

The login credentials are the `USER_*` values in `.env.development`; `READONLY_*` is a user that may only read data.
`make start-be` also writes the backend output to `backend/dev.log`, which the hidden debug page and `/api/logs` show (see [`deployment/README.md`](./deployment/README.md#logs-and-data-without-ssh)).

### Testing

Run `make test-all` to run the backend, frontend, and e2e tests.
The e2e tests live in the root workspace:

- `npm run test:e2e` runs them against an isolated test database, regenerated from seed data for each run
- `make test-e2e-dev` runs them with a UI against the running development instance on port 3001
  (on WSL without WSLg: `make test-e2e-dev PLAYWRIGHT_UI_ARGS=--ui-host=0.0.0.0`, then open the printed URL in a browser)

## Deployment

Production is deployed via the manually started `deploy` GitHub Actions workflow or locally via `make deploy-build`.
A UAT instance runs on the same server.
See [`deployment/README.md`](./deployment/README.md) for both.
