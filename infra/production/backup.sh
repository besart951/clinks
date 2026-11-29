#!/usr/bin/env bash
# Run with PostgreSQL 18 client tools, and a restic repository on Swiss Backup.
set -euo pipefail
umask 077
: "${PGDATABASE:?source database required}" "${CLINKS_CONFIG_DIR:?}" "${RESTIC_REPOSITORY:?}" "${RESTIC_PASSWORD_FILE:?}"
psql -Xq --set ON_ERROR_STOP=1 --file="$(dirname -- "$0")/require-cross-tenant-role.sql"
# A stable path lets restic find the previous snapshot. Lock the directory across overlapping timers.
stage=${CLINKS_BACKUP_STAGE:-${XDG_CACHE_HOME:-$HOME/.cache}/clinks-backup}
install -d -m 700 -- "$stage"
exec 9<"$stage"
flock -n 9 || { echo 'Another CLinks backup is running' >&2; exit 1; }
trap 'rm -f -- "$stage/clinks.dump"' EXIT
pg_dump --format=custom --file="$stage/clinks.dump"
pg_restore --list "$stage/clinks.dump" > /dev/null
restic backup --tag clinks "$stage/clinks.dump" "$CLINKS_CONFIG_DIR"
restic check --read-data-subset=1%
if [[ -n "${BACKUP_STAMP:-}" ]]; then touch -- "$BACKUP_STAMP"; fi
