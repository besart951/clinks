#!/usr/bin/env bash
# Start a disposable, unnetworked copy of the target on the VPS. The source is never mounted.
set -euo pipefail
umask 077
live=clinks-storage-postgres-1
box=clinks-homecare-transfer-rehearsal
if [[ ${1:-} == stop ]]; then
    [[ $(docker inspect -f '{{index .Config.Labels "ch.clinks.homecare-rehearsal"}}:{{.HostConfig.NetworkMode}}' "$box") == true:none ]]
    docker rm -fv "$box" > /dev/null
    exit
fi
[[ ${1:-} == start && $# == 1 ]] || { echo "Usage: rehearsal.sh start|stop" >&2; exit 2; }
if docker inspect "$box" >/dev/null 2>&1; then echo 'Rehearsal already exists' >&2; exit 2; fi
image=$(docker inspect -f '{{.Image}}' "$live")
docker run -d --name "$box" --network none --label ch.clinks.homecare-rehearsal=true \
    --tmpfs /var/lib/postgresql:rw,mode=0700,uid=70,gid=70 --env POSTGRES_HOST_AUTH_METHOD=trust --env POSTGRES_DB=clinks \
    "$image" -c wal_level=logical >/dev/null
trap 'docker rm -fv "$box" >/dev/null' ERR
for _ in {1..45}; do
    if docker exec "$box" pg_isready -qh 127.0.0.1 -U postgres -d clinks 2>/dev/null; then break; fi
    sleep 1
done
docker exec "$box" psql -Xq -U postgres -d clinks -v ON_ERROR_STOP=1 -c \
    'CREATE ROLE clinks_app; CREATE ROLE clinks_api IN ROLE clinks_app; CREATE ROLE clinks_sync; CREATE ROLE clinks_replication IN ROLE clinks_sync; CREATE ROLE powersync;'
docker exec "$live" pg_dump -U postgres -Fc --no-owner --no-subscriptions clinks | \
    docker exec -i "$box" pg_restore -U postgres -d clinks --exit-on-error --no-owner --single-transaction
echo 'Isolated rehearsal database ready'
