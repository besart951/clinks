#!/usr/bin/env bash
# Playwright invokes apt itself. Give package-index updates on fresh runners time to release the lock.
set -euo pipefail
if [[ -f /etc/clinks-ci-chrome-ready ]] && command -v google-chrome >/dev/null 2>&1; then
    google-chrome --version
    exit 0
fi
log=$(mktemp)
trap 'rm -f "$log"' EXIT
for delay in 5 10 20 40 60 0; do
    if pnpm --filter @clinks/web exec playwright install --with-deps chrome 2>&1 | tee "$log"; then
        exit 0
    else
        status=$?
    fi
    if [[ $delay == 0 ]] || ! grep -Eq 'Could not get lock /var/(lib/(apt|dpkg)|cache/apt)/|Unable to lock directory /var/lib/apt/lists/' "$log"; then
        exit "$status"
    fi
    sleep "$delay"
done
