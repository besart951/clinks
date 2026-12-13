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
pg pg_dump -U postgres -Fc clinks >"$tmp/database.dump"
pg pg_dumpall -U postgres --globals-only >"$tmp/roles.sql"
docker exec -i -u postgres clinks-storage-postgres-1 pg_restore -l <"$tmp/database.dump" >/dev/null
cp -a config "$tmp"
if [[ -L current ]]; then
    cp -aL current/config "$tmp/env"
    readlink current >"$tmp/release"
fi
(cd "$tmp"; find . -type f ! -name SHA256SUMS -print0 | sort -z | xargs -0 sha256sum > SHA256SUMS)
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
