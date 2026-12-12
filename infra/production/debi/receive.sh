#!/bin/bash
set -euo pipefail
umask 077
cd /srv/clinks
[[ $# == 2 && $2 =~ ^[0-9a-f]{40}$ ]] || exit 2
mode=$1
export RELEASE=$2
export CONFIG_DIR="/srv/clinks/releases/$RELEASE/config"
install -d -m 700 "$CONFIG_DIR"
exec 9>/srv/clinks/release.lock
flock 9
if [[ $mode == providers ]]; then
    tmp=$(mktemp "$CONFIG_DIR/providers.XXXX")
    trap 'rm -f "$tmp"' EXIT
    cat > "$tmp"
    python3 - "$tmp" <<'PY'
import sys
from pathlib import Path
required = set('S3_ENDPOINT S3_BUCKET S3_REGION AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY SMTP_URL MAIL_FROM'.split())
allowed = required | set('MAIL_WORKER MAIL_RATE_PER_SECOND MAIL_DAILY_LIMIT MAIL_UNDO_SECONDS MAIL_SPF_INCLUDE SMTP_RELAY_URL INBOUND_DOMAIN INBOUND_IMAP_URL STRIPE_SECRET_KEY STRIPE_WEBHOOK_SECRET STRIPE_PRICES STRIPE_TAX'.split())
media = set('MEDIA_S3_BUCKET MEDIA_S3_REGION MEDIA_S3_ENDPOINT MEDIA_S3_ACCESS_KEY MEDIA_S3_SECRET_KEY'.split())
allowed |= media | {'MEDIA_QUOTA_BYTES','MEDIA_POSTGRES'}
seen = set()
for line in Path(sys.argv[1]).read_text().splitlines():
    if not line.strip() or line.startswith('#'):
        continue
    key, sep, value = line.partition('=')
    if not sep or key not in allowed or key in seen or not value.strip():
        sys.exit('Invalid or duplicate provider setting')
    seen.add(key)
if seen & media and media - seen:
    sys.exit('Incomplete media provider configuration')
if required - seen:
    sys.exit('Missing settings: ' + ', '.join(sorted(required - seen)))
PY
    cat config/api.base "$tmp" > "$CONFIG_DIR/api.env.next"
    mv "$CONFIG_DIR/api.env.next" "$CONFIG_DIR/api.env"
    if grep -Eq '^(MEDIA_S3_BUCKET=.|MEDIA_POSTGRES=true$)' "$tmp"; then
        { grep '^DATABASE_URL=' config/api.base; grep -E '^(S3_BUCKET|MEDIA_S3_(BUCKET|REGION|ENDPOINT|ACCESS_KEY|SECRET_KEY)|MEDIA_QUOTA_BYTES|MEDIA_POSTGRES)=' "$tmp"; } > "$CONFIG_DIR/media-worker.env.next"
        mv "$CONFIG_DIR/media-worker.env.next" "$CONFIG_DIR/media-worker.env"
    else
        rm -f "$CONFIG_DIR/media-worker.env"
    fi
    cp config/{collab,powersync}.env "$CONFIG_DIR/"
    exit
fi
[[ $mode == release && -s "$CONFIG_DIR/api.env" ]] || exit 2
if [[ ! -d repository.git ]]; then git init --bare -q repository.git; fi
git --git-dir=repository.git fetch -q --depth=1 https://github.com/besart951/clinks.git refs/heads/main
[[ $(git --git-dir=repository.git rev-parse FETCH_HEAD) == "$RELEASE" ]] || { echo 'Push superseded'; exit 1; }
source_dir="/srv/clinks/releases/$RELEASE/source"
mkdir -p "$source_dir"
git --git-dir=repository.git archive "$RELEASE" infra | tar -x -C "$source_dir"
docker load
docker image inspect "clinks-workspace:$RELEASE" "clinks-edge:$RELEASE" >/dev/null
cd "$source_dir/infra/production"
. debi/hosts.sh
python3 debi/configure-origins.py
sed 's/sslmode: verify-full/sslmode: disable/g' powersync.yaml > /srv/clinks/config/powersync.yaml
chmod 644 /srv/clinks/config/powersync.yaml
chmod 644 ../powersync/sync-config.yaml
compose=(docker compose -p clinks-live -f compose.yml -f debi/vps.yml)
if [[ -s "$CONFIG_DIR/media-worker.env" ]]; then
    # The existing release job transfers a worker only for S3. For database-only
    # releases use the matching workspace image and the release's isolated worker recipe.
    if grep -qx 'MEDIA_POSTGRES=true' "$CONFIG_DIR/media-worker.env" && ! grep -q '^MEDIA_S3_BUCKET=' "$CONFIG_DIR/media-worker.env"; then
        docker build --build-arg "WORKSPACE_IMAGE=clinks-workspace:$RELEASE" -t "clinks-media-worker:$RELEASE" - < Dockerfile.media
    fi
    docker image inspect "clinks-media-worker:$RELEASE" >/dev/null
    compose+=(-f debi/media-worker.yml)
fi
"${compose[@]}" config -q
for name in "$WEB_HOST" "$API_HOST" "$SYNC_HOST" "$COLLAB_HOST"; do
    getent ahostsv4 "$name" | awk '{print $1}' | grep -Fx 83.228.246.96 >/dev/null || { echo "DNS missing: $name"; exit 1; }
done
export DATABASE_OWNER_URL="postgres://postgres:$(cat /srv/clinks/config/owner)@postgres:5432/clinks"
docker run --rm --network clinks-database -e DATABASE_OWNER_URL "clinks-workspace:$RELEASE" node packages/db/src/migrate.ts
unset DATABASE_OWNER_URL
"${compose[@]}" up -d --no-build --wait api collab
"${compose[@]}" up -d --no-build --no-deps caddy
curl --fail --retry 6 --retry-all-errors "https://$API_HOST/.well-known/jwks.json" -o /dev/null
"${compose[@]}" up -d --no-build --wait --wait-timeout 180
if [[ ! -s "$CONFIG_DIR/media-worker.env" ]]; then
    # Removing the optional configuration also stops an earlier worker with its old credentials.
    docker ps -q --filter label=com.docker.compose.project=clinks-live --filter label=com.docker.compose.service=media-worker | xargs -r docker stop > /dev/null
fi
public_home_hash() {
    local body
    body=$(curl -fsS --max-time 15 "$1") || return
    [[ $body == *'<link rel="canonical" href="https://clinks.ch/"'* ]] || return 1
    printf '%s' "$body" | sha256sum | cut -d' ' -f1
}

workspace_path=/
if [[ -f debi/web-routes/00-public-landing.caddy ]]; then
    workspace_path=/workspace
fi

entry_points_match() {
    local apex www workspace
    workspace=$(curl -fsS --max-time 15 "https://$WEB_HOST$workspace_path" | sha256sum | cut -d' ' -f1) || return
    [[ $workspace == "$expected" ]] || return 1
    if [[ $workspace_path == /workspace ]]; then
        apex=$(public_home_hash "https://$APEX_HOST/") && www=$(public_home_hash "https://$WEB_HOST/") &&
            [[ $apex == "$www" ]]
    fi
}

expected=$(docker exec clinks-live-caddy-1 sha256sum /srv/index.html | cut -d' ' -f1)
for attempt in {1..10}; do
    if entry_points_match; then
        break
    fi
    [[ $attempt != 10 ]] || { echo 'Public landing or Workspace differs from release'; exit 1; }
    sleep 2
done
curl -fsS "https://$WEB_HOST/besmir/login" | grep -F 'Login | PlanerLink' >/dev/null
ln -sfn "$source_dir" /srv/clinks/current
