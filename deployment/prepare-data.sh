#!/bin/sh
# Prepares the data folder, which holds what deployments and reverts do not swap: the .env, the database and the logs
# (see "Data Folder" in README.md; keep the paths in step with pm2.config.js and the Makefile).
# Up to December 2026 the .env and the database were in the app folder and the logs in ~/apps/logs.
# This moves them once and never overwrites a file in the data folder. The app must be stopped.
#
# `sh prepare-data.sh check` only checks that the .env and the database exist, in the data folder or the old place,
# so that a deployment can fail before it stops the app.
set -e

DEPLOYMENT_DIR=$(cd "$(dirname "$0")" && pwd)
APP_DIR="$HOME/apps/scaffolding"
DATA_DIR="$HOME/apps/data/scaffolding"
ENV_FILE="$DATA_DIR/.env"
DATABASE="$DATA_DIR/production.db"
LOG_DIR="$DATA_DIR/logs"
OLD_LOG_DIR="$HOME/apps/logs"

require_file() {
  if [ ! -f "$1" ]; then
    echo "$1 is missing" >&2
    exit 1
  fi
}

if [ ! -e "$ENV_FILE" ]; then require_file "$APP_DIR/.env"; fi
if [ -e "$DATABASE" ]; then
  old_database=""
else
  if [ ! -f "$APP_DIR/.env" ]; then require_file "$DATABASE"; fi
  old_database=$(cd "$APP_DIR" && node "$DEPLOYMENT_DIR/database.js" install-path)
  require_file "$old_database"
fi
if [ "$1" = check ]; then exit 0; fi

mkdir -p "$LOG_DIR"

# the .env moves last, as it names the old path of the database: so this can continue after an interruption
if [ -n "$old_database" ]; then sh "$DEPLOYMENT_DIR/move-database.sh" "$old_database" "$DATABASE"; fi
# other copies of the database, which every deployment used to carry over
for file in "$APP_DIR"/*.db; do
  if [ -e "$file" ] && [ ! -e "$DATA_DIR/$(basename "$file")" ]; then
    sh "$DEPLOYMENT_DIR/move-database.sh" "$file" "$DATA_DIR/$(basename "$file")"
  fi
done
if [ ! -e "$ENV_FILE" ]; then
  mv "$APP_DIR/.env" "$ENV_FILE"
elif [ -e "$APP_DIR/.env" ]; then
  # Nothing may use it any more, e.g. a cron job that still starts in the app folder would open an outdated database.
  echo "$ENV_FILE is used: renaming the one in the app folder to .env.outdated"
  mv "$APP_DIR/.env" "$APP_DIR/.env.outdated"
fi

# fail2ban counts all old failed logins again if it finds them in a log at a new path (see "Log Files" in README.md).
# So the old logs become the rotated logs, which it does not read, and the content of an existing log never changes.
# They are copied, as fail2ban still watches the old one until its reload. Without them the app can start too.
for name in app cron; do
  old_log="$OLD_LOG_DIR/$name.log"
  rotated_log="$LOG_DIR/$name.log.1"
  if [ -f "$old_log" ] && [ ! -e "$rotated_log" ]; then
    { if [ -f "$old_log.1" ]; then cat "$old_log.1"; fi && cat "$old_log"; } > "$rotated_log.tmp" &&
      mv "$rotated_log.tmp" "$rotated_log" ||
      echo "Could not take over $old_log" >&2
  fi
done
