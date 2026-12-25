#!/bin/sh
# Moves a SQLite database: sh move-database.sh <database> <new path>
# SQLite keeps the journal of an interrupted write in a file next to its database (`-journal`, or `-wal` and `-shm`
# in WAL mode, which the app does not use) and applies it when it opens the database the next time.
# So these files move along, and none of an earlier database stays at the new path, where it would damage this one.
set -e

database=$1
target=$2

if [ -e "$target" ]; then
  echo "Not moving $database: $target already exists" >&2
  exit 1
fi
for suffix in -journal -wal -shm; do
  rm -f "$target$suffix"
  if [ -e "$database$suffix" ]; then mv "$database$suffix" "$target$suffix"; fi
done
mv "$database" "$target"
