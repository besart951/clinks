#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
for script in *.sh; do bash -n "$script"; done
dir=$(mktemp -d)
trap 'rm -rf -- "$dir"' EXIT
touch "$dir"/{api,collab,powersync}.env
export BACKEND=test SYNC_VERSION=test CONFIG_DIR=$dir
docker compose -f db.yml config -q
docker compose -f vps.yml config --format json | python3 -c '
import json, sys
s = json.load(sys.stdin)["services"]
assert set(s) == {"api", "powersync", "collab"}
assert sum(int(i["mem_limit"]) for i in s.values()) <= 896 * 1024**2
assert all(not i.get("ports") for i in s.values())
'
here=$PWD
# Exercise the release probes without making network calls or contacting Docker.
mkdir -p "$dir/probe/bin" "$dir/probe/www/current"
printf 'site\n' > "$dir/probe/www/current/index.html"
cat > "$dir/probe/bin/curl" <<'STUB'
#!/bin/bash
set -euo pipefail
[[ "$1" == --disable && " $* " == *" --max-time 10 "* ]]
status=200
case "${!#}" in
    https://api.clinks.ch/.well-known/jwks.json)
        if [[ $CASE == retry && ! -e retried ]]; then touch retried; exit 28; fi
        body='{"keys":[{"kty":"OKP","crv":"Ed25519","kid":"active","x":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"}]}'
        if [[ $CASE == empty ]]; then body='{"keys":[]}'; fi
        if [[ $CASE == redirect ]]; then status=302; fi ;;
    https://api.clinks.ch/health)
        body='{"status":"ok"}'
        if [[ $CASE == timeout ]]; then exit 28; fi
        if [[ $CASE == fallback ]]; then body='<html>private-reply</html>'; fi
        if [[ $CASE == outdated ]]; then body='{"status":"down"}'; fi ;;
    https://codelinks.clinks.ch/)
        body=$'site\n'
        if [[ $CASE == wrong ]]; then body='previous version'; fi ;;
    https://www.clinks.ch/besmir/login)
        body='Login | PlanerLink'
        if [[ $CASE == error ]]; then status=503; fi ;;
    https://www.clinks.ch/workspace)
        body=''
        if [[ $CASE != missing ]]; then status=410; fi ;;
    *) exit 1 ;;
esac
printf '%s\n%s' "$body" "$status"
STUB
chmod +x "$dir/probe/bin/curl"
(
    cd "$dir/probe"
    export PATH="$dir/probe/bin:$PATH"
    CASE=valid python3 "$here/check-http.py"
    CASE=retry python3 "$here/check-http.py" --wait-for-jwks
    test -e retried
    for scenario in empty redirect timeout fallback outdated wrong error missing; do
        if CASE=$scenario python3 "$here/check-http.py" >log 2>&1; then
            echo "Unexpected probe success: $scenario" >&2
            exit 1
        fi
        grep -q '^CLinks HTTP check failed:' log
        if grep -q 'private-reply' log; then exit 1;fi
    done
)
mkdir "$dir/site" "$dir/output"
echo ok > "$dir/site/index.html"
tar -cf - -C "$dir/site" . | (cd "$dir/output"; python3 "$here/unpack.py" site)
cmp "$dir/site/index.html" "$dir/output/index.html"
ln -s /etc/passwd "$dir/site/link"
if tar -cf - -C "$dir/site" link | (cd "$dir/output";python3 "$here/unpack.py" site 2>/dev/null);then exit 1;fi
if tar -cf - -C "$dir/site" index.html | (cd "$dir";python3 "$here/unpack.py" bundle 2>/dev/null);then exit 1;fi
if SSH_ORIGINAL_COMMAND='release anything' bash gate.sh;then exit 1;fi
cd "$dir"
# A recent work in progress must never hide a missing, stale or incomplete backup.
mkdir -p backups/.new.partial
echo partial > backups/.new.partial/database.dump
reject_backup() {
    if python3 "$here/backup-set.py" --fresh >/dev/null 2>&1; then
        echo 'Incomplete or stale backup accepted' >&2
        exit 1
    fi
}
reject_backup
published=backups/20261201T030000123456789
mkdir -p "$published/config"
for part in database.dump roles.sql config/{owner,storage-key,signing.pem,api.base,collab.env,powersync.env,api-password,replication-password,metadata-password,sync-token}; do
    echo fixture > "$published/$part"
done
reject_backup
manifest() {
    (cd "$published"; find . -type f ! -name SHA256SUMS -print0 | sort -z | xargs -0 sha256sum > SHA256SUMS)
}
manifest
[[ $(python3 "$here/backup-set.py" --fresh) == "$published" ]]
touch -d '26 hours ago' "$published/database.dump"
reject_backup
[[ $(python3 "$here/backup-set.py") == "$published" ]]
touch "$published/database.dump"
echo 0001_example.sql > "$published/migrations.txt"
reject_backup
manifest
[[ $(python3 "$here/backup-set.py" --fresh) == "$published" ]]
echo release > "$published/release"
manifest
reject_backup
mkdir "$published/env"
for part in api collab powersync; do echo fixture > "$published/env/$part.env"; done
manifest
[[ $(python3 "$here/backup-set.py" --fresh) == "$published" ]]
: > "$published/roles.sql"
reject_backup
mkdir -p www releases
for i in 1 2 3; do
    printf -v sha '%040d' "$i"
    mkdir "releases/$sha"
    printf '%064d\n%064d\n' 1 "$i" >"releases/$sha/version"
    mkdir "www/$(printf '%064d' "$i")"
    if [[ $i == 2 ]];then ln -s "releases/$sha" previous;fi
    if [[ $i == 3 ]];then ln -s "releases/$sha" current;fi
done
python3 "$here/prune.py"
test -s current/version && test -s previous/version
test "$(ls www|wc -l)" == 2
test "$(ls releases|wc -l)" == 2
echo 'Deployment tests passed'
