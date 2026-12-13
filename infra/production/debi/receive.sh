#!/bin/bash
set -euo pipefail
umask 077
cd /srv/clinks
[[ $# == 2 && $2 =~ ^[0-9a-f]{40}$ ]] || exit 2
mode=$1
export RELEASE=$2
exec 9>release.lock
flock -w 300 9
latest() {
    [[ "$(git ls-remote https://github.com/besart951/clinks.git refs/heads/main | cut -f1)" == "$RELEASE" ]] || { echo 'Superseded release' >&2; exit 1; }
}
latest
if [[ $mode == status ]]; then
    if [[ -s current/version ]]; then paste -sd' ' current/version; else echo 'none none'; fi
    exit 0
fi
export CONFIG_DIR="$PWD/incoming/$RELEASE"
install -d -m 700 "$CONFIG_DIR"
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
    cp config/{collab,powersync}.env "$CONFIG_DIR/"
    exit 0
fi
[[ $mode == release && -s "$CONFIG_DIR/api.env" ]]
[[ $(df -Pk . | awk 'NR==2{print $4}') -gt 8388608 ]]
. ./hosts.sh
base=$PWD
work=$(mktemp -d "$PWD/releases/.stage.XXXXXXXX")
trap 'rm -rf -- "$work"' EXIT
cd "$work"
python3 "$base/unpack.py" bundle
sha256sum -c --strict --quiet SHA256SUMS
mapfile -t parts < version
backend=${parts[0]}
web=${parts[1]}
[[ ${#parts[@]} == 2 && $backend =~ ^[0-9a-f]{64}$ && $web =~ ^[0-9a-f]{64}$ ]]
for piece in version powersync.yaml sync-config.yaml vps.yml backend.zst site.zst; do
    if [[ -e "$piece" ]]; then grep -Fqx "$(sha256sum "$piece")" SHA256SUMS; fi
done
if [[ -f backend.zst ]]; then
    zstd -dc backend.zst | docker load
    rm backend.zst
fi
docker image inspect "clinks-workspace:$backend" >/dev/null
if [[ -f site.zst ]]; then
    mkdir site
    zstd -dc site.zst | (cd site; python3 "$base/unpack.py" site)
    rm site.zst
    test -s site/index.html
    chmod -R a+rX site
    if [[ ! -e "$base/www/$web" ]]; then mv site "$base/www/$web"; fi
fi
test -s "$base/www/$web/index.html"
mv "$CONFIG_DIR" config
export CONFIG_DIR=$work/config
sync=$(python3 "$base/configure-origins.py")
printf 'BACKEND=%s\nSYNC_VERSION=%s\n' "$backend" "$sync" >.env
docker compose -f vps.yml config -q
cd "$base"
latest
if [[ $(readlink current || :) == "releases/$RELEASE" ]]; then
    bash check.sh
    exit 0
fi
bash backup.sh
docker compose --env-file "$work/.env" -f "$work/vps.yml" pull --policy missing powersync
export DATABASE_OWNER_URL="postgres://postgres:$(cat config/owner)@postgres:5432/clinks"
docker run --rm --memory 320m --cpus 1 --network clinks-database -e DATABASE_OWNER_URL "clinks-workspace:$backend" node packages/db/src/migrate.ts
unset DATABASE_OWNER_URL
dest="releases/$RELEASE"
if [[ -d "$dest" ]]; then
    [[ "$(readlink previous || :)" != "$dest" ]]
    rm -rf -- "$dest"
fi
mv "$work" "$dest"
trap - EXIT
bash activate.sh "$dest"
python3 prune.py
