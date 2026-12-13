#!/bin/bash
# Restore into a temporary PostgreSQL cluster without network access or a persistent volume.
set -euo pipefail
cd /srv/clinks
exec 8>backup.lock
flock 8
latest=$(ls -1d backups/20*T* | tail -1)
(cd "$latest"; sha256sum -c --quiet SHA256SUMS)
img=$(docker inspect -f '{{.Image}}' clinks-storage-postgres-1)
name=clinks-drill-$$
docker run -d --name "$name" --network none --memory 384m --cpus 0.6 -e POSTGRES_HOST_AUTH_METHOD=trust -e POSTGRES_USER=restore_admin -e POSTGRES_DB=clinks "$img" postgres -c wal_level=logical >/dev/null
trap 'docker rm -fv "$name" >/dev/null' EXIT
for i in {1..50}; do
    if docker exec "$name" pg_isready -U restore_admin -d clinks -h 127.0.0.1 >/dev/null; then break; fi
    sleep 1
done
docker exec -i "$name" psql -Xq -v ON_ERROR_STOP=1 -U restore_admin -d clinks < "$latest/roles.sql"
docker exec -i "$name" pg_restore -U restore_admin -d clinks --exit-on-error < "$latest/database.dump"
docker exec "$name" psql -XAt -U restore_admin -d clinks -c 'SELECT count(*) FROM schema_migrations'
echo "Restore passed: $latest"
