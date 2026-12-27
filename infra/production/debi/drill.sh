#!/bin/bash
# Restore into a temporary PostgreSQL cluster without network access or a persistent volume.
set -euo pipefail
cd /srv/clinks
exec 8>backup.lock
flock 8
latest=$(python3 backup-set.py)
(cd "$latest"; sha256sum -c --strict --quiet SHA256SUMS)
img=$(docker inspect -f '{{.Image}}' clinks-storage-postgres-1)
name=clinks-drill-$$
docker run -d --name "$name" --network none --memory 384m --cpus 0.6 -e POSTGRES_HOST_AUTH_METHOD=trust -e POSTGRES_USER=postgres -e POSTGRES_DB=clinks "$img" postgres -c wal_level=logical >/dev/null
trap 'docker rm -fv "$name" >/dev/null' EXIT
for i in {1..50}; do
    if docker exec "$name" pg_isready -U postgres -d clinks -h 127.0.0.1 >/dev/null; then break; fi
    sleep 1
done
# PostgreSQL 18 checks the original grantor. Bootstrap with the same superuser
# as the source. Only its CREATE is redundant, keep ALTER ROLE and all grants.
sed '/^CREATE ROLE postgres;$/d' "$latest/roles.sql" | docker exec -i "$name" psql -Xq -v ON_ERROR_STOP=1 -U postgres -d clinks
docker exec -i "$name" pg_restore -U postgres -d clinks --exit-on-error < "$latest/database.dump"
query() { docker exec "$name" psql -XAt -v ON_ERROR_STOP=1 -U postgres -d clinks -c "$1"; }
[[ $(query "SELECT pg_has_role('clinks_api','clinks_app','MEMBER')
    AND pg_has_role('clinks_replication','clinks_sync','MEMBER')
    AND NOT pg_has_role('clinks_api','postgres','MEMBER')") == t ]]
count=$(query 'SELECT count(*) FROM schema_migrations')
[[ "$count" =~ ^[1-9][0-9]*$ ]]
if [[ -f $latest/migrations.txt ]]; then
    query 'SELECT name FROM public.schema_migrations ORDER BY name COLLATE "C"' | cmp - "$latest/migrations.txt"
else
    echo 'Legacy backup without a migration list. Only the count was checked.' >&2
fi
echo "Restored $count migrations and verified role memberships."
echo "Restore passed: $latest"
