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

`make help` lists the available commands, also in `backend/`.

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
Locally all logins share the password `local`, so switching roles only needs the user name (e.g. `admin`, `mitarbeiter` or `sysadmin`).
`make start-be` also writes the backend output to `backend/dev.log`, which the debug page and `/api/logs` show (see [`deployment/README.md`](deployment/README.md#logs-and-data-without-ssh)).

## Configuration

The backend reads its configuration from the `.env` file in its working directory, or from the file in `CONFIG_PATH`.
`backend/src/config.ts` reads every variable and fails at startup if a required one is missing; `.env.development` has all of them with local values.

- The `VITE_*` variables are also built into the frontend, so changing them needs a new build (see [Environment](deployment/README.md#environment)).
- The system administrator and the diagnostics login are optional (see [Roles](README.md#roles)).
- The `MCP_*` variables turn on the access of AI assistants (see [AI assistants over MCP](deployment/README.md#ai-assistants-over-mcp)).
- The `DROPBOX_*` variables belong to a Dropbox app (see [Dropbox](backend/README.md#dropbox)).
- On the server, edit `~/apps/data/scaffolding/.env` and restart the app with `pm2 restart scaffolding`.
  Variables that are already set take precedence over the file, which PM2 uses for the paths of the [data folder](deployment/README.md#data-folder).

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

Request lines name the user after the host: the user name, `invalid-credentials` for a rejected user name and password, `invalid-token` for a rejected token of an AI assistant, or `-` without credentials.
The requests of an AI assistant have the name of the user who connected it.
Requests are logged with the level of their response: 5xx is `ERROR`, 4xx and requests the client cancelled are `WARN`.
The 401 that asks a browser for the login on its first request is `INFO`, only a 401 for a wrong user name or password is `WARN`.
The 401 that makes an AI assistant renew its token, which it does every hour, is `INFO` too.
The 401 that completes a logout is `INFO` too, with the user `logged-out`.

An error passed to `logWarn` or `logError` is logged with its stack trace, cause and properties.
Multi-line entries like these repeat the timestamp and level on every line, so the level filter of the [log endpoint](deployment/README.md#log-endpoint) keeps the whole entry.
A route does not need to log an error it throws: the error handler logs it together with the method and URL of the request.
A crash of the app or a cron task is logged as `ERROR` before it exits.

### Device of the user

Each time the app loads in a browser, it sends the screen size, window size, pixel ratio and touch points to the backend, which logs them with the device type, OS and browser read from the user agent, and the full user agent:

```txt
2026-01-01T10:00:00.000Z INFO  Device of admin: mobile, iOS 26.0, Safari 26.0, screen 375x667, window 375x548, pixel ratio 2, touch points 5, user agent "Mozilla/5.0 (iPhone; ..."
```

Basic Auth has no sign-in request, so the app sends this on every page load.
Navigating within the app logs nothing, so `/api/logs?grep=Device%20of` lists about one line per visit, as far back as the log goes.
The backend also keeps the latest page load of each user in the `last_page_load` table, which the "Aktivität" tab of the [debug page](deployment/README.md#debug-page) shows; the diagnostics login reports nothing, as it may not store data.
AI assistants load no pages, so the tab shows the latest use of the assistants of each user next to it.
Phones send a user agent without the model and often with a frozen OS version, so the sizes are the more reliable hint at the device.
iPads claim to be a Mac and are logged as tablets because of their touch screen.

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
