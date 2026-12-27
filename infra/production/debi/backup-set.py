"""Validate a staged or published snapshot. Only the restore drill reads the full dump."""

import argparse
import re
import sys
import time
from pathlib import Path


def latest_backup():
    published = [
        p
        for p in Path("backups").glob("20*T*")
        if re.fullmatch(r"20[0-9]{6}T[0-9]{6,15}", p.name)
    ]
    if not published:
        sys.exit("No published CLinks backup")
    return max(published)


def validate(directory, fresh):
    manifest = directory / "SHA256SUMS"
    if directory.is_symlink() or manifest.is_symlink() or not manifest.is_file():
        sys.exit("Invalid backup directory or missing checksum list")

    required = {"database.dump", "roles.sql"}
    required.update(
        "config/" + name
        for name in (
            "owner",
            "storage-key",
            "signing.pem",
            "api.base",
            "collab.env",
            "powersync.env",
            "api-password",
            "replication-password",
            "metadata-password",
            "sync-token",
        )
    )
    listed = set()
    for line in manifest.read_text().splitlines():
        match = re.fullmatch(r"[a-f0-9]{64}  \./(.+)", line)
        if not match or ".." in Path(match[1]).parts or Path(match[1]).is_absolute():
            sys.exit("Invalid backup checksum entry")
        listed.add(match[1])

    if (
        "release" in listed
        or (directory / "release").exists()
        or (directory / "env").exists()
    ):
        required.update(
            {"release", "env/api.env", "env/collab.env", "env/powersync.env"}
        )
    if "migrations.txt" in listed or (directory / "migrations.txt").exists():
        required.add("migrations.txt")
    for name in sorted(required):
        path = directory / name
        if (
            name not in listed
            or path.parent.is_symlink()
            or path.is_symlink()
            or not path.is_file()
            or not path.stat().st_size
        ):
            sys.exit("Missing or incomplete backup component: " + name)

    if fresh:
        now = time.time()
        if not all(
            0 <= now - p.stat().st_mtime < 25 * 3600
            for p in (manifest, directory / "database.dump")
        ):
            sys.exit("No successful CLinks backup in the last 25 hours")


parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--staged", type=Path)
parser.add_argument("--fresh", action="store_true")
args = parser.parse_args()
snapshot = args.staged or latest_backup()
validate(snapshot, args.fresh)
print(snapshot)
