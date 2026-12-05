# Deployment

## Environment

When the environment files need to be updated it has to be done in two places:

- `.env.production` - build time
  - The variables are interpolated into the frontend code itself
  - Local deployments need it in the repository root before building
  - CI deployments write it from the `ENV_PRODUCTION` secret of the `production` GitHub environment (paste the full file content there)

- `.env` - remote
  - This needs to be done on the remote before restarting the backend
  - Each upgrade carries it over from the previous install

## Images (Logo and Favicon)

The PNGs in `frontend/public/` (`logo_pdf.png` for the PDF header, `favicon.png`) are placeholders, so the real branding stays out of git and CI.
Production builds leave them out (test and development builds keep them); the real images only exist on the server in `~/apps/scaffolding/dist/static/`.

- Each upgrade copies every `*.png` from the live install into the new one; it stops before any downtime if there are none
- In production (`REQUIRE_REAL_IMAGES=true`, set in `pm2.config.js`) the backend refuses to start if a required image is missing or still a placeholder (checked by hash in `backend/src/helpers/brandingImages.ts`)
- To change a production image, replace the file in `~/apps/scaffolding/dist/static/` (no deployment needed, PDFs read it at render time)
- On a fresh install, copy the real PNGs there by hand
- When adding or changing a placeholder, update its hash in `brandingImages.ts` (a unit test fails otherwise)
- UAT is not handled: it runs a development build with the placeholders

## Release via CI

The `deploy` workflow (`.github/workflows/deploy.yml`) is started manually from the GitHub Actions tab and only runs on `main`.
Choose one of these actions:

- `deploy` - run all tests, build, upload, and activate the new version (causes brief downtime)
- `deploy-with-migrations` - like `deploy`, but backs up the database and runs migrations (see below)
- `upload` - run all tests, build, and upload without activating
- `upgrade` - activate the previously uploaded version (causes brief downtime)
- `upgrade-with-migrations` - like `upgrade`, but backs up the database and runs migrations
- `revert` - roll back to the previous version (causes brief downtime)

Restrict the `production` environment's deployment branches to `main`, so its secrets are only available to runs from `main`.

It needs these secrets in the `production` GitHub environment:

| Secret            | Content                                                   |
| ----------------- | --------------------------------------------------------- |
| `SSH_PRIVATE_KEY` | Private key of a dedicated deploy key (see below)         |
| `SSH_KNOWN_HOSTS` | `known_hosts` entry of the production machine (see below) |
| `SSH_ADDRESS`     | Address of the production machine                         |
| `SSH_PORT`        | SSH port of the production machine                        |
| `SSH_USER`        | SSH user on the production machine                        |
| `ENV_PRODUCTION`  | Full content of the root `.env.production`                |

Each secret is only passed to the single step that needs it, so dependency install scripts and the build never see the SSH details.
The connection details are written to `~/.ssh/config` as the host alias `production`, and the Makefile connects via `SSH_HOST=production`, so they never appear in env vars or command logs.
The `VITE_*` values still end up in the frontend bundle, which every browser that opens the app downloads.

To set everything up, run these commands from the repository root with `SSH_ADDRESS`, `SSH_PORT`, and `SSH_USER` set and the [GitHub CLI](https://cli.github.com/) logged in:

```bash
# Create a dedicated deploy key
ssh-keygen -t ed25519 -C github-deploy -f github-deploy -N ''

# Authorize it on the production machine (without port forwarding or a terminal)
ssh -p "$SSH_PORT" "$SSH_USER@$SSH_ADDRESS" \
  "echo 'no-port-forwarding,no-agent-forwarding,no-X11-forwarding,no-pty $(cat github-deploy.pub)' >> ~/.ssh/authorized_keys"

# Store the secrets in the production environment
gh secret set SSH_PRIVATE_KEY --env production < github-deploy
# SSH stores the host key as "[address]:port", or as the bare address for port 22
if [ "$SSH_PORT" = 22 ]; then KNOWN_HOST="$SSH_ADDRESS"; else KNOWN_HOST="[$SSH_ADDRESS]:$SSH_PORT"; fi
ssh-keygen -F "$KNOWN_HOST" | grep -v '^#' | gh secret set SSH_KNOWN_HOSTS --env production
gh secret set SSH_ADDRESS --env production --body "$SSH_ADDRESS"
gh secret set SSH_PORT --env production --body "$SSH_PORT"
gh secret set SSH_USER --env production --body "$SSH_USER"
gh secret set ENV_PRODUCTION --env production < .env.production

# The private key now only lives in GitHub
rm github-deploy github-deploy.pub
```

`SSH_KNOWN_HOSTS` is taken from your own `known_hosts`, so connect to the production machine once with the same `SSH_ADDRESS` and `SSH_PORT` before running this.
If `ssh-keygen -F "$KNOWN_HOST"` prints nothing, the secret would be empty and the workflow fails in its "Set up SSH" step.
To revoke the deploy key, remove its line from `~/.ssh/authorized_keys` on the production machine.

## Release from a local machine

To build, test, and upload a new version to the server:

```bash
make deploy-build
```

To activate the uploaded version on the server (causes brief downtime), run `make deploy-upgrade`, or `make deploy-upgrade-with-migrations` for releases with migrations.
To roll back to the previous version, run `make deploy-revert`.

## Database Migrations

Application startup does not run database migrations automatically.
When a release contains a new TypeORM migration, run it explicitly on the deployment target.

Test the migration on UAT before running it on production:

```bash
cd ~/apps/deployment && make migrate-uat
```

For production, take a fresh database backup before running the migration.
The application should be stopped while the production database is copied or migrated, so there are no concurrent writes.

For a production release that includes migrations, use the migration-aware upgrade command from the repository root:

```bash
make deploy-upgrade-with-migrations
```

This invokes the deployment target:

```bash
cd ~/apps/deployment && make update-with-migrations
```

That target stops the production PM2 app, creates a timestamped database backup, copies the existing production database and log files into the new app directory, switches `next-scaffolding` into `scaffolding`, runs pending migrations, and only then starts production again.

To create only the backup against the currently active production app directory:

```bash
cd ~/apps/deployment && make backup-database
```

To run only the migration step against the currently active production app directory:

```bash
cd ~/apps/deployment && make migrate
```

The migration step runs the deployed JavaScript datasource:

```bash
cd ~/apps/scaffolding && CONFIG_PATH=.env ./node_modules/.bin/typeorm migration:run --dataSource ./dist/src/db/dataSource.js
```

Do not use the backend development migration command for deployed production data, because production only deploys the compiled `dist/` output.

## CRON

Aside from the application deployment there are some cron jobs which should be created.

The task jobs:

```txt
0 4 * * * cd ~/apps/scaffolding && /root/.nvm/versions/node/v22.18.0/bin/node dist/src/tasks/backup/task.js >> cron.log 2>&1
0 3 * * 1 cd ~/apps/scaffolding && /root/.nvm/versions/node/v22.18.0/bin/node dist/src/tasks/overdue_email/task.js >> cron.log 2>&1
0 5 1,15 * * cd ~/apps/scaffolding && /root/.nvm/versions/node/v22.18.0/bin/node dist/src/tasks/prepared_orders_mail/task.js >> cron.log 2>&1
```

The job to truncate large log files:

```txt
0 5 * * * echo "$(tail -n 10000 ~/apps/scaffolding/app.log)" > ~/apps/scaffolding/app.log
0 5 * * * echo "$(tail -n 10000 ~/apps/scaffolding/cron.log)" > ~/apps/scaffolding/cron.log
```

The job to renew certificates:

```txt
0 2 * * 1 certbot renew --webroot -w ~/apps/scaffolding/dist/static/
```

The application serves HTTPS directly via PM2 and loads the certificate files into memory at startup.
Renewing the certificate on disk does not make the running process pick up the new one, so the app must be restarted after every renewal.
Certbot supports this via a deploy hook, which only runs when a certificate is actually renewed (not on every no-op weekly check).

To set this up on the remote:

```bash
mkdir -p /etc/letsencrypt/renewal-hooks/deploy
ln -s ~/apps/deployment/certbot-restart-app.sh /etc/letsencrypt/renewal-hooks/deploy/certbot-restart-app.sh
```

The hook script itself is checked into [`deployment/certbot-restart-app.sh`](./certbot-restart-app.sh).

## UAT Environment

The UAT environment is a parallel instance of the application used for testing. It lives in `~/apps/uat-scaffolding` and is managed by its own PM2 configuration.

### Management

- **Start**: `cd ~/apps/deployment && make start-uat`
- **Stop**: `cd ~/apps/deployment && make stop-uat`
- **Update**: Managed via the root Makefile's `make uat-deploy` target, which invokes `make update-uat` on the server.

### Configuration

UAT uses its own `.env` file and `data.db` database, which are persistent across updates.

#### One-Time Setup

To initialize the UAT environment for the first time:

1. Create the directory on the remote machine:

   ```bash
   ssh -p ${SSH_PORT} ${SSH_USER}@${SSH_ADDRESS} 'mkdir -p ~/apps/uat-scaffolding'
   ```

2. Upload the development configuration as the initial UAT config:

   ```bash
   scp -P ${SSH_PORT} .env.development ${SSH_USER}@${SSH_ADDRESS}:~/apps/uat-scaffolding/.env
   ```

3. You can now edit `~/apps/uat-scaffolding/.env` on the server to change the port or database name if needed.

   Changing the `STATIC_FILE_ROOT` to `./dist/static` makes sense for example.
