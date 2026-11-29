#!/usr/bin/env bash
# PGHOST/PGUSER/PGPASSFILE refer to the isolated test cluster; never restore into an existing database.
set -euo pipefail
umask 077
dump=${1:?path to a restored pg_dump archive}
test -r "$dump"
drill="clinks_drill_$(date +%s)_${RANDOM}"
createdb --template=template0 "$drill"
trap 'dropdb --if-exists "$drill"' EXIT
pg_restore --exit-on-error --single-transaction --dbname="$drill" "$dump"
psql -X --set ON_ERROR_STOP=1 --dbname="$drill" --file="$(dirname -- "$0")/verify-restored-database.sql"
