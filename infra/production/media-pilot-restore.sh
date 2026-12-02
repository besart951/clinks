#!/usr/bin/env bash
# Disposable local development database created by the isolated media acceptance harness.
set -euo pipefail
umask 077
source_db=${1:?synthetic database name required}
[[ "$source_db" =~ ^clinks_test_[a-z0-9]+_[a-z0-9]+$ ]] || { echo "Expected a synthetic test database" >&2; exit 2; }
case ${PGHOST:-localhost} in localhost|127.0.0.1|::1) ;; *) echo "Expected local PostgreSQL" >&2; exit 2;; esac
target="clinks_media_drill_$(date +%s)_$RANDOM"
dir=$(mktemp -d)
here=$(cd -- "$(dirname -- "$0")" && pwd)
pgcli(){
 if [[ -n ${MEDIA_PILOT_PG_CONTAINER:-} ]]; then
  docker exec -i -e PGUSER -e PGPASSWORD "$MEDIA_PILOT_PG_CONTAINER" "$@"
 else
  "$@"
 fi
}
created=false
finish(){
 if [[ "$created" == true ]]; then pgcli dropdb --if-exists "$target"; fi
 rm -f -- "$dir/snapshot.dump" "$dir/source.txt" "$dir/restored.txt"
 rmdir -- "$dir"
}
trap finish EXIT
pgcli pg_dump --format=custom --dbname="$source_db" >"$dir/snapshot.dump"
pgcli createdb --template=template0 "$target"
created=true
pgcli pg_restore --exit-on-error --single-transaction --dbname="$target" <"$dir/snapshot.dump"
pgcli psql -Xq --set ON_ERROR_STOP=1 --dbname="$target" <"$here/verify-restored-database.sql" >/dev/null
pgcli psql -XqAt --set ON_ERROR_STOP=1 --dbname="$source_db" <"$here/media-restore-fingerprint.sql" >"$dir/source.txt"
pgcli psql -XqAt --set ON_ERROR_STOP=1 --dbname="$target" <"$here/media-restore-fingerprint.sql" >"$dir/restored.txt"
cmp -- "$dir/source.txt" "$dir/restored.txt"
# Exercise quota boundaries, delivery failures and lease checks on the disposable restored copy.
report=$({
 cat <<'SQL'
BEGIN;
INSERT INTO auth.media_uploads(id,tenant_id,scope,library_id,asset_id,title,language,mime,size_bytes,status,multipart_id,expires_at,lease_until)
 SELECT uuidv7(),tenant_id,scope,library_id,id,'Test','de','video/webm',CASE scope WHEN 'physio' THEN 700 ELSE 900 END,
 CASE scope WHEN 'physio' THEN 'failed' ELSE 'processing' END,'pilot',now()+interval '1 hour',now()-interval '1 minute' FROM media_assets;
UPDATE mail_outbox SET status='failed' WHERE media_scope='spitex';
SQL
 cat "$here/media-monitor.sql"
 echo 'ROLLBACK;'
} | pgcli psql -XqAt -v ON_ERROR_STOP=1 -v quota_bytes=1000 -v warn_pct=70 -v critical_pct=90 --dbname="$target")
awk -F '|' '$2==700 && $4==1 && $5==0 && $6>0 && $9=="warning"{w++}
 $2==900 && $4==0 && $5==1 && $7>0 && $9=="critical"{c++} END{exit !(w==1 && c==1)}' <<<"$report"
cat "$dir/restored.txt"

