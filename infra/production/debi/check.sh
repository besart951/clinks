#!/bin/bash
set -euo pipefail
cd /srv/clinks
for name in clinks-storage-postgres-1 clinks-live-{api,collab,powersync}-1; do
    [[ $(docker inspect -f '{{.State.Health.Status}}' "$name") == healthy ]]
done
python3 check-http.py
python3 backup-set.py --fresh >/dev/null
echo 'CLinks healthy'
