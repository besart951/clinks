#!/usr/bin/env bash
# PGHOST/PGUSER/PGPASSFILE refer to the isolated test cluster; never restore into an existing database.
set -euo pipefail
umask 077
dump=${1:?path to a restored pg_dump archive}
scripts=$(dirname -- "$0")
migrations="$dump.migrations"
[[ -f $dump && -r $dump && -s $dump ]]
if [[ $# == 2 && $2 == --legacy && ! -e $migrations && ! -L $migrations ]]; then
  echo 'Legacy backup without a migration list. Only baseline checks will run.' >&2
elif [[ $# != 1 || -L $migrations || ! -f $migrations || ! -s $migrations || ! -r $migrations ]]; then
  echo 'Expected the migration list beside the dump. Use --legacy only for old backups without a list.' >&2
  exit 1
fi
drill="clinks_drill_$(date +%s)_${RANDOM}"
createdb --template=template0 "$drill"
trap 'dropdb --if-exists "$drill"' EXIT
pg_restore --exit-on-error --single-transaction --dbname="$drill" "$dump"
if [[ $# == 1 ]] && ! psql -XqAt --set ON_ERROR_STOP=1 --dbname="$drill" --file="$scripts/migration-list.sql" | cmp -s - "$migrations"; then
  echo 'Restored migration history does not match the backup' >&2
  exit 1
fi
psql -X --set ON_ERROR_STOP=1 --dbname="$drill" --file="$scripts/verify-restored-database.sql"
