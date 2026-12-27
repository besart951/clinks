#!/bin/bash
set -euo pipefail
cd /srv/clinks
for name in clinks-storage-postgres-1 clinks-live-{api,collab,powersync}-1; do
    [[ $(docker inspect -f '{{.State.Health.Status}}' "$name") == healthy ]]
done
curl -fsS --max-time 10 https://api.clinks.ch/health >/dev/null
curl -fsS --max-time 10 https://api.clinks.ch/.well-known/jwks.json >/dev/null
curl -fsS --max-time 10 https://codelinks.clinks.ch/ | cmp - www/current/index.html
curl -fsS --max-time 10 https://www.clinks.ch/besmir/login | grep -F 'Login | PlanerLink' >/dev/null
[[ $(curl -sS --max-time 10 -o /dev/null -w '%{http_code}' https://www.clinks.ch/workspace) == 410 ]]
python3 backup-set.py --fresh >/dev/null
echo 'CLinks healthy'
