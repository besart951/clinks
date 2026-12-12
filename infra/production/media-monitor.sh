#!/usr/bin/env bash
# Run using the same private operational connection as monitor.sh.
set -euo pipefail
: "${MEDIA_QUOTA_BYTES:?upload quota per tenant required}" "${PGDATABASE:?}"
warn=${MEDIA_WARN_PCT:-70}
critical=${MEDIA_CRITICAL_PCT:-90}
if ! [[ $MEDIA_QUOTA_BYTES =~ ^[1-9][0-9]*$ && $warn =~ ^[1-9][0-9]?$ && $critical =~ ^([1-9][0-9]?|100)$ ]] || (( warn >= critical )); then
 echo 'Expected a positive capacity and increasing percentage limits up to 100.' >&2
 exit 2
fi
here=$(cd -- "$(dirname -- "$0")" && pwd)
report=$(psql -XqAt -F '|' -v ON_ERROR_STOP=1 -v quota_bytes="$MEDIA_QUOTA_BYTES" -v warn_pct="$warn" -v critical_pct="$critical" -f "$here/require-cross-tenant-role.sql" -f "$here/media-monitor.sql")
printf '%s\n' "$report"
level=0
while IFS='|' read -r tenant _ _ failed stalled _ delivery_failed _ quota _; do
 [[ -n $tenant ]] || continue
 if [[ $quota == critical ]] || (( stalled > 0 )); then level=2
 elif [[ $quota == warning ]] || (( failed > 0 || delivery_failed > 0 )); then (( level > 0 )) || level=1
 fi
done <<<"$report"
exit "$level"

