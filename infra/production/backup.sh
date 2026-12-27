#!/usr/bin/env bash
# Run with PostgreSQL 18 client tools, and a restic repository on Swiss Backup.
set -euo pipefail
umask 077
: "${PGDATABASE:?source database required}" "${CLINKS_CONFIG_DIR:?}" "${RESTIC_REPOSITORY:?}" "${RESTIC_PASSWORD_FILE:?}"
scripts=$(dirname -- "$0")
psql -Xq --set ON_ERROR_STOP=1 --file="$scripts/require-cross-tenant-role.sql"
# Restic stores symlinks as links. Each service needs its actual settings after a restore.
config=$(realpath -e -- "$CLINKS_CONFIG_DIR")
config_hashes() {
  local files=("$config"/{api,collab,powersync}.env) file
  for file in "${files[@]}"; do
    if [[ -L $file || ! -f $file || ! -s $file || ! -r $file ]]; then
      echo "Missing or invalid configuration for $(basename -- "$file")" >&2
      return 1
    fi
  done
  sha256sum -- "${files[@]}"
}
migration_list() {
  psql -XqAt --set ON_ERROR_STOP=1 --file="$scripts/migration-list.sql"
}
# A stable path lets restic find the previous snapshot. Lock the directory across overlapping timers.
stage=${CLINKS_BACKUP_STAGE:-${XDG_CACHE_HOME:-$HOME/.cache}/clinks-backup}
install -d -m 700 -- "$stage"
exec 9<"$stage"
flock -n 9 || { echo 'Another CLinks backup is running' >&2; exit 1; }
dump="$stage/clinks.dump"
migrations="$dump.migrations"
before=$(config_hashes)
if [[ -L $dump || -L $migrations ]]; then echo 'Linked staging files' >&2; exit 1; fi
trap 'rm -f -- "$dump" "$migrations"' EXIT
migration_list > "$migrations"
if [[ ! -s $migrations ]]; then echo 'Missing migration history' >&2; exit 1; fi
pg_dump --format=custom --file="$dump"
if ! migration_list | cmp -s - "$migrations"; then
  echo 'Migration history changed during the dump' >&2
  exit 1
fi
pg_restore --list "$dump" > /dev/null
restic backup --tag clinks -- "$dump" "$migrations" "$config"
restic check --read-data-subset=1%
after=$(config_hashes)
if [[ $before != "$after" || $(realpath -e -- "$CLINKS_CONFIG_DIR") != "$config" ]]; then
  echo 'Configuration changed during backup' >&2
  exit 1
fi
if [[ -n "${BACKUP_STAMP:-}" ]]; then touch -- "$BACKUP_STAMP"; fi
