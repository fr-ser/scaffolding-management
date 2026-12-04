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

### Setup

After the tools above are installed you can run `make install-all` to install all dependencies.

Then run `cd backend && make db-seed` to create a local database with seed data.

Then run `make start-be` and `make start-fe` in different terminals.
Now you can visit the URL shown in the frontend command to visit the page.

For the credentials see the backend README.

### Testing

The backend and frontend have independent tests.

The root workspace contains the e2e tests.

Run `make test-all` to run all available tests across all levels.
Run `npm run lint` from the root to lint the e2e tests.

#### E2E Tests

The following hints can help running e2e tests:

- in order to run the tests against an isolated test database use:
  `npm run test:e2e`
  - the isolated test database is regenerated from seed data for each Playwright run.
- in order to run tests with a UI against the running development instance on port 3001 use:
  `make test-e2e-dev`

## Deployment

The application is deployed either via the manually started `deploy` GitHub Actions workflow or locally via the `make deploy-build` command.
See [`deployment/README.md`](./deployment/README.md) for details.

Local deployments require SSH access to the target environment and these environment variables:

- SSH_USER
- SSH_ADDRESS
- SSH_PORT

### UAT Environment

The project includes a User Acceptance Testing (UAT) environment hosted on the same server as production but on a different port (default 3001).
It uses the development configuration and is isolated from production data.

- `make uat-deploy`: Build and deploy to the UAT environment.
- `make uat-start`: Start the UAT service on the server.
- `make uat-stop`: Stop the UAT service on the server.
