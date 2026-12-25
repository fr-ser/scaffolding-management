#!/bin/sh
# Keeps errors for longer than the rest of a log: sh keep-old-errors.sh <old log>
# logrotate runs it right before it deletes an old log, e.g. app.log.2 (see logrotate.conf).
# It adds the error lines to e.g. app.log.errors, which keeps the newest 1 MB.
set -e

MAX_BYTES=1048576
old_log=$1
errors="${old_log%.*}.errors"
export LC_ALL=C # match bytes, as a crash can leave invalid characters in a log

# `<time> ERROR ...` as written by the app and its tasks, and the line that Node.js itself writes when it runs out of memory
{
  if [ -f "$errors" ]; then cat "$errors"; fi
  grep -aE '^([0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9:.]+Z ERROR |FATAL ERROR: )' "$old_log" || [ $? -eq 1 ]
} > "$errors.tmp"

if [ "$(wc -c < "$errors.tmp")" -gt "$MAX_BYTES" ]; then
  # one byte more than allowed, so that dropping everything up to the first line break only drops a cut line
  tail -c $((MAX_BYTES + 1)) "$errors.tmp" | tail -n +2 > "$errors.newest"
  mv "$errors.newest" "$errors.tmp"
fi

if [ -s "$errors.tmp" ]; then mv "$errors.tmp" "$errors"; else rm "$errors.tmp"; fi
