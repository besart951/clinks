#!/bin/bash
set -euo pipefail
umask 077
cd /srv/clinks
exec 8>backup.lock
flock 8
mkdir -p backups
tmp=$(mktemp -d backups/.new.XXXXXXXX)
trap 'rm -rf -- "$tmp"' EXIT
pg() { docker exec -u postgres clinks-storage-postgres-1 "$@"; }
# The very first pre-release backup can precede schema creation.
capture_migrations() {
    local has_schema
    has_schema=$(pg psql -XAt -v ON_ERROR_STOP=1 -U postgres -d clinks -c "SELECT to_regclass('public.schema_migrations') IS NOT NULL")
    if [[ $has_schema == t ]]; then
        pg psql -XAt -v ON_ERROR_STOP=1 -U postgres -d clinks -c 'SELECT name FROM public.schema_migrations ORDER BY name COLLATE "C"'
    fi
}
capture_migrations >"$tmp/migrations.txt"
if [[ -L current && ! -s $tmp/migrations.txt ]]; then
    echo 'Active release without applied migrations' >&2
    exit 1
fi
pg pg_dump -U postgres -Fc clinks >"$tmp/database.dump"
# Do not publish a list from a concurrent migration alongside another schema.
capture_migrations | cmp - "$tmp/migrations.txt"
if [[ ! -s $tmp/migrations.txt ]]; then rm "$tmp/migrations.txt"; fi
pg pg_dumpall -U postgres --globals-only >"$tmp/roles.sql"
docker exec -i -u postgres clinks-storage-postgres-1 pg_restore -l <"$tmp/database.dump" >/dev/null
cp -a config "$tmp"
if [[ -L current ]]; then
    cp -aL current/config "$tmp/env"
    readlink current >"$tmp/release"
fi
(cd "$tmp"; find . -type f ! -name SHA256SUMS -print0 | sort -z | xargs -0 sha256sum > SHA256SUMS)
python3 backup-set.py --staged "$tmp" >/dev/null
mv "$tmp" "backups/$(date -u +%Y%m%dT%H%M%S%N)"
trap - EXIT
# Retain one daily snapshot for seven days, plus the two most recent snapshots.
python3 - <<'PY'
from pathlib import Path
import shutil
days = set()
for i, p in enumerate(sorted(Path("backups").glob("20*T*"),reverse=True)):
    if p.is_symlink() or not (p / "SHA256SUMS").is_file():
        continue
    day = p.name[:8]
    if i >= 2 and (day in days or len(days) >= 7):
        shutil.rmtree(p)
    else:
        days.add(day)
PY
