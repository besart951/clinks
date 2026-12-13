#!/bin/bash
set -euo pipefail
cd /srv/clinks
new=$1
[[ $new =~ ^releases/[a-f0-9]{40}$ && -f "$new/version" ]]
old=$(readlink current || :)
switch_link() {
    ln -sfn "$1" "$2.next"
    mv -Tf "$2.next" "$2"
}
dc() {
    local path=$1
    shift
    CONFIG_DIR="$PWD/$path/config" docker compose --env-file "$path/.env" -f "$path/vps.yml" "$@"
}
start() {
    local path=$1 hash
    hash=$(sed -n '2p' "$path/version") || return 1
    [[ $hash =~ ^[a-f0-9]{64}$ ]] || return 1
    dc "$path" up -d --no-build --wait --wait-timeout 120 api collab || return 1
    curl -fsS --max-time 10 --retry 5 --retry-all-errors https://api.clinks.ch/.well-known/jwks.json -o /dev/null || return 1
    dc "$path" up -d --no-build --wait --wait-timeout 150 || return 1
    switch_link "$hash" www/current || return 1
    bash check.sh
}
revert() {
    trap - INT TERM HUP
    echo 'Deployment failed. Reverting application.' >&2
    if [[ -n "$old" ]]; then
        start "$old"
    else
        rm -f www/current
        dc "$new" down
    fi
    exit 1
}
trap revert INT TERM HUP
start "$new" || revert
if [[ -n "$old" && "$new" != "$old" ]]; then switch_link "$old" previous; fi
switch_link "$new" current
trap - INT TERM HUP
echo "Active: $new"
