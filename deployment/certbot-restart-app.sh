#!/bin/bash
# Certbot deploy hook: restarts the production app after a certificate renewal.
# Install by symlinking (or copying) this file into
# /etc/letsencrypt/renewal-hooks/deploy/ on the remote host, then chmod +x it.
# Certbot only runs deploy hooks when a certificate is actually renewed, so
# this does not fire on the no-op weeks of the `certbot renew` cron job.
set -e

# Certbot runs from cron with a minimal PATH and without the nvm setup of a login shell,
# so load nvm to find `pm2` of the default Node version (which also follows Node updates).
if ! command -v pm2 > /dev/null; then
  export NVM_DIR="${NVM_DIR:-$HOME/.nvm}"
  # shellcheck source=/dev/null
  . "$NVM_DIR/nvm.sh"
fi

pm2 restart scaffolding
