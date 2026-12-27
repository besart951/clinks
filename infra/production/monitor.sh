#!/usr/bin/env bash
# Run from the private monitoring host. Exit status integrates with the operator's alert transport.
set -euo pipefail
: "${API_HEALTH_URL:?}" "${SYNC_HEALTH_URL:?}" "${PGDATABASE:?}" "${BACKUP_STAMP:?}"
check_endpoint() {
  local service=$1 url=$2 status
  if ! status=$(curl --disable --silent --max-time 10 --output /dev/null --write-out '%{http_code}' --url "$url") ||
     [[ ! $status =~ ^2[0-9][0-9]$ ]]; then
    echo "$service health check failed" >&2
    return 1
  fi
}
check_endpoint API "$API_HEALTH_URL"
check_endpoint PowerSync "$SYNC_HEALTH_URL"
psql -Xq --set ON_ERROR_STOP=1 --file="$(dirname -- "$0")/require-cross-tenant-role.sql" --file=- <<'SQL'
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_replication_slots WHERE database=current_database() AND slot_type='logical')
 OR EXISTS (SELECT 1 FROM pg_replication_slots WHERE database=current_database() AND slot_type='logical'
 AND (NOT active OR confirmed_flush_lsn IS NULL OR pg_wal_lsn_diff(pg_current_wal_lsn(),confirmed_flush_lsn)>268435456))
 THEN RAISE EXCEPTION 'logical replication missing, inactive or over 256 MiB behind'; END IF;
 IF (SELECT count(*) FROM audit WHERE action IN ('auth.locked','auth.sign_in_failed') AND created_at>now()-interval '5 minutes')>=20
 THEN RAISE EXCEPTION 'high failed sign-in rate'; END IF;
 IF (SELECT count(*) FROM mail_outbox WHERE status='failed' AND created_at>now()-interval '1 hour')>=3
 AND (SELECT count(*) FILTER (WHERE status='failed')::float/greatest(count(*),1) FROM mail_outbox
 WHERE created_at>now()-interval '1 hour' AND status IN ('sent','bounced','failed'))>0.01
 THEN RAISE EXCEPTION 'more than 1 %% of mails failed in the last hour'; END IF;
 IF EXISTS (SELECT 1 FROM auth.mail_queue WHERE due_at<now()-interval '30 minutes' AND (locked_until IS NULL OR locked_until < now()))
 THEN RAISE EXCEPTION 'mail queue stalled: no MAIL_WORKER is sending'; END IF;
END $$;
SQL
if [[ ! -f $BACKUP_STAMP ]] || ! modified=$(stat -Lc %Y -- "$BACKUP_STAMP" 2>/dev/null); then
  echo 'Missing or unreadable backup timestamp' >&2
  exit 1
fi
age=$(( $(date +%s) - modified ))
if (( age < 0 || age >= 26 * 3600 )); then
  echo 'Backup timestamp is in the future or at least 26 hours old' >&2
  exit 1
fi
if [[ -n "${COMPOSE_FILE:-}" ]]; then
  recent=$(docker compose logs --no-color --since 5m api)
  if [[ "$recent" == *'"event":"billing.webhook_failed"'* ]]; then
    echo 'Stripe webhook failures in the last five minutes' >&2
    exit 1
  fi
fi

if [[ -n ${MEDIA_QUOTA_BYTES:-} ]]; then
  "$(dirname -- "$0")/media-monitor.sh"
fi
