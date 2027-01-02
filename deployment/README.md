# Deployment

## Host Setup

What a server needs to run the app, and how to set up a new one.
Everything runs as `root` on a Linux server with `apt` and systemd, and all files are in `/root/apps`.

### Required tools

| Tool                                 | Needed for                                                                                                          |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------- |
| SSH server                           | Deployments connect with a key (see [Release via CI](#release-via-ci))                                              |
| `rsync`                              | Uploads of a new version                                                                                            |
| `make`                               | Upgrades, reverts and the other targets of `~/apps/deployment/Makefile`                                             |
| [nvm](https://github.com/nvm-sh/nvm) | Installing Node.js where `pm2.config.js` and the cron jobs expect it                                                |
| Node.js                              | Running the app, in the version of [`.tool-versions`](../.tool-versions) (see [Updating Node.js](#updating-nodejs)) |
| PM2                                  | Keeping the app running and starting it after a reboot                                                              |
| cron and `logrotate`                 | The scheduled tasks and the log rotation (see [CRON](#cron))                                                        |
| certbot                              | The HTTPS certificate (see [CRON](#cron) for its installation and renewal)                                          |
| fail2ban                             | Blocking failed logins and scanners (see [fail2ban](#fail2ban) for its setup)                                       |

```bash
apt-get install -y rsync make cron logrotate
# then install nvm as described in its README, and in a new SSH session:
nvm install <version in .tool-versions>
nvm alias default <version in .tool-versions>
npm install -g pm2
pm2 startup    # prints a command if it could not set up the start after a reboot itself: run it
```

### First installation

An upgrade reuses files of the running version, so it fails on a server without one.
The first version is therefore put in place by hand.

1. Install the required tools above.
   Certbot and fail2ban can wait until the app runs.
2. Let GitHub Actions connect to the server: set up the deploy key and the `SSH_*` secrets (see [Release via CI](#release-via-ci)).
3. Run the `deploy` workflow with the action `upload`, or `make deploy-build` locally.
   It creates the [data folder](#data-folder) too.
4. Put these files on the server:
   - `~/apps/data/scaffolding/.env` (see [Environment](#environment)), with `USE_HTTPS=false` until there is a certificate
   - `~/apps/data/scaffolding/production.db`, from a [backup on the old server](#database-backups-on-the-server) or the folder `/backup/database` in Dropbox; without it, the next step creates an empty database
   - the real [images](#images-logo-and-favicon), into `~/apps/next-scaffolding/dist/static/`
5. Activate the uploaded version and start it:

   ```bash
   mv ~/apps/next-scaffolding ~/apps/scaffolding
   cd ~/apps/scaffolding && npm install --omit=dev --no-audit
   cd ~/apps/deployment && make migrate check-database start-production
   ```

6. Point the domain to the server, install certbot (see [CRON](#cron)) and request the certificate, which needs the running app on port 80:

   ```bash
   certbot certonly --webroot -w /root/apps/scaffolding/dist/static -d <domain>
   ```

   Then set `USE_HTTPS=true` and the `HTTPS_*_PATH` variables in the `.env`, and run `pm2 restart scaffolding`.

7. Set up the renewal of the certificate and the [cron jobs](#cron), [fail2ban](#fail2ban) and, if needed, [UAT](#uat-environment).

From then on, use the normal deployment.

## Environment

When the environment files need to be updated it has to be done in two places:

- `.env.production` - build time
  - The variables are interpolated into the frontend code itself
  - Local deployments need it in the repository root before building
  - CI deployments write it from the `ENV_PRODUCTION` secret of the `production` GitHub environment (paste the full file content there)

- `~/apps/data/scaffolding/.env` - remote
  - This needs to be done on the remote before restarting the backend
  - It is in the [data folder](#data-folder), so upgrades and reverts leave it alone

All variables, required and optional, are listed in [Configuration](../DEVELOPMENT.md#configuration).

## Data Folder

Everything the app writes, and its `.env`, is in `~/apps/data/scaffolding/` on the server, outside the app folders (`scaffolding`, `next-scaffolding` and `backup-scaffolding`), which upgrades and reverts swap:

| File                     | Content                                                                                              |
| ------------------------ | ---------------------------------------------------------------------------------------------------- |
| `.env`                   | The [environment](#environment) of the backend                                                       |
| `production.db`          | The live database                                                                                    |
| `backup-production.db`   | The database from before the last upgrade, for a revert; only exists if that upgrade ran migrations  |
| `next-production.db`     | The copy an upgrade runs migrations on; only stays after a failed upgrade, until the next one        |
| `reverted-production.db` | The database that the last revert replaced, with the data entered between the upgrade and the revert |
| `logs/`                  | The [logs](#log-files)                                                                               |

`pm2.config.js` passes the paths of the `.env`, the database and the log to the app as `CONFIG_PATH`, `DB_PATH` and `LOG_FILE_PATH`.
They take precedence over the `.env`, so a `DB_PATH` in it has no effect in production.
The [cron jobs](#cron) get the same paths through `run-task.js`.

These are not in the data folder:

- the [images](#images-logo-and-favicon), which belong to the served files of an install and are copied by every upgrade
- the [database backups](#database-backups-on-the-server) in `~/apps/database-backups/` and the certificates in `/etc/letsencrypt/`, which deployments do not swap either
- the data of [UAT](#uat-environment), whose folder is updated in place

Never move, replace or delete a database without the files that SQLite may keep next to it (`production.db-journal`, or `-wal` and `-shm`): they belong to an interrupted write, and SQLite would apply them to another database at the same path.
`sh ~/apps/deployment/move-database.sh <database> <new path>` takes care of them.

## Images (Logo and Favicon)

The PNGs in `frontend/public/` (`logo_pdf.png` for the PDF header, `favicon.png`) are placeholders, so the real branding stays out of git and CI.
Production builds leave them out (test and development builds keep them); the real images only exist on the server in `~/apps/scaffolding/dist/static/`.

- Each upgrade copies every `*.png` from the live install into the new one; it stops before any downtime if there are none
- The backend refuses to start if one of the images is missing from `STATIC_FILE_ROOT`
- To change a production image, replace the file in `~/apps/scaffolding/dist/static/` (no deployment needed, PDFs read it at render time)
- On a fresh install, copy the real PNGs there by hand
- UAT runs a development build and keeps the placeholders

## Release via CI

The `deploy` workflow (`.github/workflows/deploy.yml`) is started manually from the GitHub Actions tab and only runs on `main`.
Choose one of these actions:

- `deploy` - run all tests, build, upload, and activate the new version (causes brief downtime)
- `upload` - run all tests, build, and upload without activating
- `upgrade` - activate the previously uploaded version (causes brief downtime)
- `revert` - roll back to the previous version (causes brief downtime, see [Reverting](#reverting))

Every upgrade backs up the database on the server first and runs pending migrations (see [Database Migrations](#database-migrations)).

Restrict the `production` environment's deployment branches to `main`, so its secrets are only available to runs from `main`.

The secrets it needs in the `production` GitHub environment are listed at the top of the workflow file.
The `VITE_*` values of `ENV_PRODUCTION` end up in the frontend bundle, which every browser that opens the app downloads.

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

This needs `rsync` (on both machines), SSH access to the server and the `SSH_USER`, `SSH_ADDRESS`, and `SSH_PORT` environment variables.

- `make deploy-build` runs all tests, builds, and uploads the new version
- `make deploy-upgrade` activates it and runs pending migrations (causes brief downtime)
- `make deploy-revert` rolls back to the previous version (see [Reverting](#reverting))

## Deployed Version

Every build records its commit, branch, uncommitted changes, and build time in `dist/build-info.txt`.
`make deploy-read-version` prints it for the active version on the server and lists the commits on `main` that are not deployed yet.
On the server, the file is `~/apps/scaffolding/dist/build-info.txt` (and `~/apps/next-scaffolding/dist/build-info.txt` for an uploaded but not yet activated version).

## Database Migrations

Migrations never run on application startup, but every upgrade runs the pending ones, so there is no separate release variant for them.
An upgrade stops production, [backs up the database](#database-backups-on-the-server) and runs the pending migrations on a copy.
Only if the migrations and the checks of the copy succeed does it activate the new version, with the copy as the live database.

If a step fails, the previous version is started again with its untouched database, and the deployment reports the failure.
The uploaded version stays in `~/apps/next-scaffolding` and the copy in `next-production.db` for investigation.

Test the migration on UAT first: `cd ~/apps/deployment && make migrate-uat`.

On the server, `cd ~/apps/deployment && make backup-database`, `make check-database`, or `make migrate` run a single step against the active install.
`make migrate` uses the compiled datasource in `dist/`, as production has no TypeScript sources: never use the backend development migration command on deployed data.

## Database Backups on the Server

Every upgrade (with or without migrations) copies the database to `~/apps/database-backups/` while production is stopped.
The copies are named `<time>_<commit>.db`, where the commit is the version that used the database until then.
The 10 newest copies are kept, in addition to the nightly Dropbox backup (see [CRON](#cron)).

`make list-database-backups` lists them, newest first.
To restore one, stop the app, move the live database away, copy the backup in its place, and start the app again:

```bash
cd ~/apps/deployment
pm2 stop scaffolding
sh move-database.sh ~/apps/data/scaffolding/production.db ~/apps/data/scaffolding/replaced-production.db
cp ~/apps/database-backups/<time>_<commit>.db ~/apps/data/scaffolding/production.db
pm2 start scaffolding
```

Make sure the restored database matches the schema of the running version: the commit in the file name tells which version it belongs to.

## Reverting

`revert` swaps back the previous version, which can be done once per upgrade.
It never changes the `.env`, and what happens to the database depends on the last upgrade:

- If it ran no migrations, the current database stays, with all data entered since then.
- If it ran migrations, the previous version may not work with the current database, so the one from before the upgrade comes back.
  The data entered since then is no longer in the app, but the replaced database stays as `reverted-production.db` in the [data folder](#data-folder) until the next such revert.

Without a previous version it fails before it stops the app.

## Log Files

| Log                                     | Written by                      |
| --------------------------------------- | ------------------------------- |
| `~/apps/data/scaffolding/logs/app.log`  | the production app, through PM2 |
| `~/apps/data/scaffolding/logs/cron.log` | the [cron jobs](#cron)          |
| `~/apps/uat-scaffolding/app.log`        | the UAT app, through PM2        |

A cron job runs `logrotate` with [`logrotate.conf`](./logrotate.conf) every day.
It copies a log above 2 MB (about 10000 lines) to `<log>.1`, replacing the previous one, and empties the log in place (`copytruncate`).
The errors of the replaced `<log>.1` move to `<log>.errors` (`keep-old-errors.sh`), which keeps the newest 1 MB, so errors stay for much longer than the other lines.

**Never shorten, copy back or replace an `app.log` in any other way**, as [fail2ban](#fail2ban) watches it.
If the file gets smaller, its first line changes or another file takes its place, fail2ban reads it again from the start.
It counts the old failed logins in it as if they had just happened, whatever their timestamps, and so bans legitimate users.
In its own log (`/var/log/fail2ban.log`) this shows as "Detected a log entry ... before the current time in operation mode. This looks like a timezone problem", although the timezone is correct.
Emptying the log in place, as `logrotate` does with `copytruncate`, and restarting fail2ban are safe.

When the path of a log changes, start with an empty log and make the old one its `<log>.1`, which fail2ban does not read.
If a log is missing when fail2ban loads its configuration, it does not watch it until the next reload, and if all logs of a jail are missing it does not start at all, not even its `sshd` jail.
So the uploads, which bring the configuration, and `make start-production` create the production log.

## Logs and Data Without SSH

The production logs and data can be read through the app itself, e.g. from a phone or a Claude Code cloud session.
Only the system administrator may do so (see [Roles](../README.md#roles)), as SQL queries can read every table, including all client data.
There are three ways:

- the [debug page](#debug-page)
- an [AI assistant](#ai-assistants-over-mcp), such as Claude Code, that the system administrator connected with their own login: it gets the tools `read_logs` and `query_database`.
  To investigate a problem, allow it only to read.
- the endpoints below

The endpoints use HTTP Basic Auth, so `curl` sends the login with every request.
`-u` without a password asks for it instead of leaving it in the shell history.

### Log Endpoint

`GET /api/logs` returns the application log and the log of the cron jobs with their older parts (see [Log Files](#log-files)) as plain text, ordered by time.
The lines of the cron log are tagged with `[cron]`, e.g. `2026-01-01T04:00:00.000Z ERROR [cron] Error in backup task`.
The format of the lines is described in [Logging](../DEVELOPMENT.md#logging).

The optional query parameters are applied in this order:

| Parameter         | Effect                                                                                     | Like      |
| ----------------- | ------------------------------------------------------------------------------------------ | --------- |
| `source=cron`     | read only the cron log (`source=app`: only the application log)                            |           |
| `level=error`     | keep only lines of this level or higher (`warn` or `error`)                                |           |
| `grep=<regex>`    | keep only lines matching the regular expression                                            | `grep -E` |
| `exclude=<regex>` | drop lines matching the regular expression                                                 | `grep -v` |
| `ignoreCase=true` | match `grep` and `exclude` case-insensitively                                              | `grep -i` |
| `context=<n>`     | also keep `n` lines before and after every match                                           | `grep -C` |
| `tail=<n>`        | keep only the last `n` lines after filtering                                               | `tail -n` |
| `download=true`   | download as `scaffolding-<source>-<timestamp>.log` (`app-cron` for both) instead of inline |           |

A line matches if it has the `level` and matches `grep`; lines without a level never match `level`.
The context lines around a match can have any level, e.g. `level=error&context=5` shows what happened before each error.

An invalid regular expression returns a 400, and so does one that takes longer than a second to match.
Regular expressions must be URL-encoded, which `--data-urlencode` takes care of:

```bash
curl -G -u "$USER_SYSADMIN_NAME" "https://<address>:<https port>/api/logs" \
  --data-urlencode 'level=error' --data-urlencode 'grep=GET|POST' --data-urlencode 'tail=200'
```

The tool `read_logs` has the same filters, without the download, and returns at most the last 500 lines.

### Querying the Database Without SSH

The "SQL" tab of the [debug page](#debug-page), which uses `POST /api/sql`, and the tool `query_database` run one SQL statement at a time on the production database.
The result has the form `{ "columns": [...], "rows": [[...]], "truncated": false }`.

- The connection is read-only, and only statements that return rows are allowed (e.g. `SELECT` or `PRAGMA table_info(client)`), one per request.
- At most 1000 rows are returned; `truncated: true` means there were more, so add a `WHERE` or `LIMIT`.
- There is no timeout, and a slow query (e.g. a large cross join) blocks the whole app until it finishes.

Two endpoints answer common questions without SQL:

- `GET /api/database/overview` returns the number of rows of each major entity and when one was last created or changed
- `GET /api/database/last-page-loads` returns the latest page load of each user with the device (see [Device of the user](../DEVELOPMENT.md#device-of-the-user)) and the latest use of an [AI assistant](#ai-assistants-over-mcp) that they connected, as long as it stays connected

All times are Unix seconds.

### Debug Page

The page at `/debug` ("Debug" in the menu bar) shows the same in the browser, but only to the system administrator.
It also shows the state of [fail2ban](#fail2ban), and lists and disconnects the connected [AI assistants](#ai-assistants-over-mcp).

## CRON

These jobs have to be created by hand with `crontab -e`.

The task jobs:

```txt
0 4 * * * /root/.nvm/versions/node/v26.14.0/bin/node ~/apps/deployment/run-task.js backup >> ~/apps/data/scaffolding/logs/cron.log 2>&1
0 3 * * 1 /root/.nvm/versions/node/v26.14.0/bin/node ~/apps/deployment/run-task.js overdue_email >> ~/apps/data/scaffolding/logs/cron.log 2>&1
0 5 1,15 * * /root/.nvm/versions/node/v26.14.0/bin/node ~/apps/deployment/run-task.js prepared_orders_mail >> ~/apps/data/scaffolding/logs/cron.log 2>&1
```

[`run-task.js`](./run-task.js) gives the task the `.env` and the database in the [data folder](#data-folder).

The job to rotate large log files (see [Log Files](#log-files)):

```txt
30 5 * * * /usr/sbin/logrotate --state ~/apps/data/scaffolding/logs/logrotate.state ~/apps/deployment/logrotate.conf
```

The certificates are renewed by the job that the [pip installation of certbot](https://certbot.eff.org/instructions?ws=other&os=pip) adds to `/etc/crontab`.
It needs no flags, because certbot reuses the method and folder of the first issue from `/etc/letsencrypt/renewal/*.conf`:

```txt
0 0,12 * * * root /opt/certbot/bin/python -c 'import random; import time; time.sleep(random.random() * 3600)' && sudo certbot renew -q
```

A pip installation does not update itself, so upgrade certbot every few months:

```bash
/opt/certbot/bin/pip install --upgrade certbot
```

The app reads the certificate only at startup, so a deploy hook of certbot restarts it (and UAT, if it runs) after every renewal.
To install the hook ([`certbot-restart-app.sh`](./certbot-restart-app.sh)) on the server:

```bash
mkdir -p /etc/letsencrypt/renewal-hooks/deploy
ln -s ~/apps/deployment/certbot-restart-app.sh /etc/letsencrypt/renewal-hooks/deploy/certbot-restart-app.sh
```

To check the setup:

```bash
# the hook is installed and points to the deployed script
ls -l /etc/letsencrypt/renewal-hooks/deploy/
# the certificates, their expiry dates, and whether a renewal would succeed (renews nothing)
certbot certificates
certbot renew --dry-run
# the renewal method and folder that `certbot renew` uses
grep -E 'authenticator|webroot' /etc/letsencrypt/renewal/*.conf
# the hook finds pm2 with cron's environment (prints the pm2 path, restarts nothing)
env -i HOME=/root PATH=/usr/bin:/bin bash -c 'export NVM_DIR=/root/.nvm; . "$NVM_DIR/nvm.sh"; command -v pm2'
# past hook runs and their errors
grep -i -A3 "hook" /var/log/letsencrypt/letsencrypt.log | tail -n 30
```

## fail2ban

[fail2ban](https://github.com/fail2ban/fail2ban) blocks IP addresses in the firewall after too many failed logins, both to the app and over SSH, and vulnerability scanners that probe the app.
The app itself does not limit failed logins.

- `sshd` jail: 5 failed SSH logins within an hour, read from the systemd journal, block the IP address on every port.
- `scaffolding` jail: 10 rejected app logins within an hour block the IP address on the ports of the app, so someone who mistyped the app password can still log in over SSH to lift the ban.
  It counts the request lines with the user `invalid-credentials`, but not the rejected tokens of [AI assistants](#ai-assistants-over-mcp): they expire every hour, and a ban would lock out all users of the assistant.
- `scaffolding-scanner` jail: 3 requests without credentials within an hour for paths that the app never serves (e.g. `/.env` or `/wp-login.php`) block the IP address on every port.
- A ban lasts an hour, and every further ban of the same address lasts twice as long as the one before, up to a week.
- Only localhost is never banned, as the admins have dynamic IP addresses.

The configuration is in [`fail2ban/`](./fail2ban), laid out like `/etc/fail2ban`, and every upgrade and revert applies it with `make fail2ban-reload`.
Only the ports of the app are not in the public repository: they are set on the server, in `/etc/fail2ban/jail.d/scaffolding-ports.local`.
Without that file the `scaffolding` jail blocks every port.

To set it up on the server, after a deployment or `upload` has copied the `deployment` folder there:

```bash
apt-get install -y fail2ban python3-systemd
# the HTTP and HTTPS ports of production and UAT, comma-separated (`ss -tlnp | grep node` lists them)
printf '[scaffolding]\nport = %s\n' '<ports>' > /etc/fail2ban/jail.d/scaffolding-ports.local
cd ~/apps/deployment && make fail2ban-reload
```

To check it and lift a ban:

```bash
fail2ban-client status sshd
fail2ban-client status scaffolding            # failed logins and banned addresses
fail2ban-client status scaffolding-scanner    # scanner requests and banned addresses
fail2ban-client get scaffolding logpath       # the logs it reads: production and UAT
fail2ban-client set scaffolding unbanip <ip>  # e.g. someone who mistyped the app password
tail -n 50 /var/log/fail2ban.log              # bans, and logins of localhost it ignored
```

`unbanip` also deletes the earlier bans of the address, so its next ban starts at an hour again.
If a user is banned without enough failed logins in the log, see [Log Files](#log-files).

The [debug page](#debug-page) and `GET /api/fail2ban/status` show the same without SSH, with the settings of the files in `/etc/fail2ban`, even before `make fail2ban-reload` applied them.
A jail with more than 5 banned addresses lists only the addresses; `fail2ban-client get <jail> banip --with-time` prints when their bans end.

## AI assistants over MCP

[AI assistants](../README.md#ai-assistants) are off until these variables are set in `~/apps/data/scaffolding/.env` and the app is restarted with `pm2 restart scaffolding`:

- `MCP_PUBLIC_URL=https://<domain>`: the address of the app without a path.
  Assistants in the cloud connect from the servers of their provider, so the app must be reachable from the internet over HTTPS; Claude only connects to port 443.
- `MCP_SECRET=<random secret>`: signs the tokens of the assistants, at least 32 characters, e.g. from `openssl rand -hex 32`.
  A new secret disconnects all assistants.
- `MCP_REDIRECT_HOSTS` (optional): the hosts that assistants may return to after the login, comma-separated, by default `claude.ai,claude.com,chatgpt.com`.
  This keeps strangers from tricking a user into connecting an assistant of theirs.
  It replaces the default, so list Claude and ChatGPT too if they should keep working.
  Programs on the user's own computer (`http://localhost`) are always allowed.

Without `MCP_PUBLIC_URL` no assistant has access and all endpoints for assistants answer `404`.

To connect an assistant:

- Claude app (web, desktop or phone): add a custom connector with the address `https://<domain>/api/mcp`.
- Claude Code: `claude mcp add --transport http scaffolding https://<domain>/api/mcp`, then log in with `/mcp`.
- Other assistants: add a remote MCP server with the same address and OAuth as the login; they need to support dynamic client registration.

On the page that asks for the access, the user chooses "Nur lesen" (the default) or "Lesen und ändern", which also allows to issue documents.
Assistants that were connected before this choice existed can only read, until they are connected again.

The "KI-Assistenten" tab of the [debug page](#debug-page) lists the connected assistants of all users and disconnects them.
It needs the optional login of the [system administrator](../README.md#roles); without it, only a new password of the user, a new `MCP_SECRET` or 30 days without use end the access.

The log names each assistant with the start of its id, which the debug page shows too, but never what was searched for or saved:

- `/api/logs?grep=Tool%20` lists each use of a tool, e.g. `Tool search_clients for <user> via "Claude" (3f2a91c4)`.
- `/api/logs?grep=saved%20` lists the changes, e.g. `Tool update_order for <user> via "Claude" (3f2a91c4) saved A12 (status, title)`.
- `/api/logs?grep=deleted%20` lists what assistants deleted, e.g. `Tool delete_created_record for <user> via "Claude" (3f2a91c4) deleted client K12`.
- `/api/logs?grep=rejected:` lists the calls that the app refused, with the reason.
- `/api/logs?grep=assistant%20%22` lists when an assistant was connected, got new tokens or was disconnected.
- `/api/logs?grep=3f2a91c4` lists everything about one assistant.

## Updating Node.js

nvm installs Node and its global packages (PM2) per version, and several places name the exact version.
Changing the version in the repository alone breaks the next deployment, so update the server in the same go.

In the repository, change the version in `.tool-versions` (CI reads it from there), the `interpreter` in `pm2.config.js` and `pm2.uat.config.js`, the cron jobs above, and `@types/node` in `backend/` and `frontend/`.

On the server, before deploying the new version:

```bash
nvm install <version>
nvm alias default <version>
node --version              # in a new SSH session: the new version
npm install -g pm2          # the deployment also does this if pm2 is missing
pm2 update                  # move the running PM2 daemon to the new version (restarts the app)
pm2 unstartup               # then run the command it prints
pm2 startup                 # then run the command it prints, so PM2 starts with the new version after a reboot
pm2 save
crontab -e                  # change the node path in the task jobs
```

Then deploy, and rebuild the native SQLite module for the new version, because the upgrade copies `node_modules` from the previous install and npm does not run its install script:

```bash
cd ~/apps/scaffolding && npm rebuild better-sqlite3 && pm2 restart scaffolding
```

Do the same in `~/apps/uat-scaffolding` (with `pm2 restart uat-scaffolding`) if UAT is in use.
Check that the app is up (`pm2 list`, `/api/health`), the logs show no errors, and the next cron run (`/api/logs?source=cron`) succeeded.
Once everything runs on the new version, `nvm uninstall <old version>` removes the old one.

## UAT Environment

UAT is a parallel instance on the same server for testing, in `~/apps/uat-scaffolding` with its own PM2 config, `.env`, and database (both kept across updates).

From the repository root:

- `make uat-deploy` builds and uploads a new version and restarts UAT
- `make uat-start` / `make uat-stop` start or stop it

One-time setup:

```bash
ssh -p ${SSH_PORT} ${SSH_USER}@${SSH_ADDRESS} 'mkdir -p ~/apps/uat-scaffolding'
scp -P ${SSH_PORT} .env.development ${SSH_USER}@${SSH_ADDRESS}:~/apps/uat-scaffolding/.env
```

Then edit that `.env` on the server: set `STATIC_FILE_ROOT=./dist/static`, adjust the ports and database name if needed, and replace the users and passwords of `.env.development`, which are public.
Remove its `MCP_PUBLIC_URL` too, or set the address of UAT and a new `MCP_SECRET` to try out [AI assistants](#ai-assistants-over-mcp).

For HTTPS, set `USE_HTTPS=true` and copy the `HTTPS_*_PATH` lines from the production `.env`: the certificate is valid for the domain on any port.
Plain HTTP requests on the `HTTP_PORT` of UAT are then redirected to its `HTTPS_PORT`, like in production, and the [certbot hook](#cron) restarts UAT after a renewal.

The UAT build shows a small banner above the navigation bar, so it is not mistaken for production.
