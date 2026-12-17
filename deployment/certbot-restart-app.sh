#!/bin/bash
# Certbot deploy hook: restarts the production app, and UAT if it runs, after a certificate renewal.
# Install by symlinking (or copying) this file into
# /etc/letsencrypt/renewal-hooks/deploy/ on the remote host, then chmod +x it.
# Certbot only runs deploy hooks when a certificate is actually renewed, so
# this does not fire on the no-op runs of the `certbot renew` cron job.
set -e

# Certbot runs from cron with a minimal PATH and without the nvm setup of a login shell,
# so load nvm to find `pm2` of the default Node version (which also follows Node updates).
if ! command -v pm2 > /dev/null; then
  export NVM_DIR="${NVM_DIR:-$HOME/.nvm}"
  # shellcheck source=/dev/null
  . "$NVM_DIR/nvm.sh"
fi

pm2 restart scaffolding

# UAT uses the same certificate with USE_HTTPS. Only restart it while it runs:
# `pm2 pid` prints 0 for a stopped app and nothing for a missing one.
uat_pid=$(pm2 pid uat-scaffolding)
if [ -n "$uat_pid" ] && [ "$uat_pid" != "0" ]; then
  pm2 restart uat-scaffolding
fi
