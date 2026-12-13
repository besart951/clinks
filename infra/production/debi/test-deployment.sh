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
mkdir "$dir/site" "$dir/output"
echo ok > "$dir/site/index.html"
tar -cf - -C "$dir/site" . | (cd "$dir/output"; python3 "$here/unpack.py" site)
cmp "$dir/site/index.html" "$dir/output/index.html"
ln -s /etc/passwd "$dir/site/link"
if tar -cf - -C "$dir/site" link | (cd "$dir/output";python3 "$here/unpack.py" site 2>/dev/null);then exit 1;fi
if tar -cf - -C "$dir/site" index.html | (cd "$dir";python3 "$here/unpack.py" bundle 2>/dev/null);then exit 1;fi
if SSH_ORIGINAL_COMMAND='release anything' bash gate.sh;then exit 1;fi
cd "$dir"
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
