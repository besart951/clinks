#!/usr/bin/env python3
"""Prepare an immutable package on debi, rehearse it, then promote exactly that package."""

import argparse
import fcntl
import hashlib
import json
import os
import subprocess
import sys
from datetime import date, datetime, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

from operations import (
    LEGACY,
    LIVE,
    ROOT,
    SANDBOX,
    allocate_ids,
    ensure_sandbox,
    private_json,
    snapshot,
    target_state,
    tenant_id,
    transact,
)
from source_evidence import digest
from transfer_package import (
    merge_reviews,
    prepare_package,
    review_queue,
    source_version,
)

__all__ = ["main", "review_queue", "source_version"]

ZONE = ZoneInfo("Europe/Zurich")


TOOL_FILES = (
    "activities.py",
    "client_index.py",
    "client_mapping.py",
    "load.sql",
    "mapping.py",
    "operations.py",
    "package_rows.py",
    "source_evidence.py",
    "staff_mapping.py",
    "transfer.py",
    "transfer_dates.py",
    "transfer_package.py",
    "visit_mapping.py",
)


def tool_version():
    folder = Path(__file__).parent
    return digest([hashlib.sha256((folder / name).read_bytes()).hexdigest() for name in TOOL_FILES])


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def optional(path, default):
    return read_json(path) if path.exists() else default


def prepare(run, cutoff, from_date=None):
    date.fromisoformat(cutoff)
    if from_date:
        date.fromisoformat(from_date)
    tenant = tenant_id()
    records = snapshot()
    ids_path = ROOT / "ids.json"
    decisions = merge_reviews(
        optional(ROOT / "reviews.json", {}),
        optional(ROOT / "manual-recheck.json", {}).get("clients", []),
        optional(LEGACY / "kontakt-namenszuordnung.json", {}),
        optional(LEGACY / "kontakt-feldzuordnung-manuell.json", {}),
    )
    package, review, registry = prepare_package(
        tenant=tenant,
        version=tool_version(),
        cutoff=cutoff,
        from_date=from_date,
        records=records,
        decisions=decisions,
        state=target_state(LIVE),
        staff_config=optional(ROOT / "staff.json", {}),
        manifest=optional(LEGACY / (tenant + ".json"), {"tenant": tenant, "rows": []}),
        registry=optional(ids_path, {}),
        new_ids=lambda count: allocate_ids(LIVE, count),
        activity_candidates=optional(LEGACY / "taetigkeiten-vorschlaege.json", {}),
    )
    run.mkdir(mode=0o700, parents=False, exist_ok=False)
    private_json(ids_path, registry)
    private_json(run / "package.json", package)
    private_json(run / "review.json", review)
    print(json.dumps(package["counts"], sort_keys=True))


def backup():
    folder = Path("/var/backups/clinks")
    folder.mkdir(mode=0o700, exist_ok=True)
    name = (
        "before-homecare-transfer-" + datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ") + ".dump"
    )
    dest = folder / name
    try:
        with dest.open("xb") as fh:
            subprocess.run(
                ["docker", "exec", LIVE, "pg_dump", "-Fc", "-U", "postgres", "clinks"],
                stdout=fh,
                check=True,
            )
            fh.flush()
            os.fsync(fh.fileno())
        with dest.open("rb") as fh:
            subprocess.run(
                ["docker", "exec", "-i", LIVE, "pg_restore", "--list"],
                stdin=fh,
                stdout=subprocess.DEVNULL,
                check=True,
            )
    except BaseException:
        dest.unlink(missing_ok=True)
        raise
    return dest


def run_action(args, run):
    if args.action == "prepare":
        if not args.cutoff:
            raise ValueError("Provide --cutoff YYYY-MM-DD")
        return prepare(run, args.cutoff, args.from_date)
    pkg = read_json(run / "package.json")
    if pkg["tenant"] != tenant_id():
        raise ValueError("This package belongs to a different pinned tenant")
    if pkg["tool_version"] != tool_version():
        raise ValueError("Transfer implementation changed; prepare and rehearse a new package")
    identity = digest(pkg)
    proof = run / "rehearsal.json"
    if args.action in ("rehearse", "undo-rehearsal"):
        box = SANDBOX
        ensure_sandbox()
    else:
        box = LIVE
        if args.confirm_tenant != tenant_id():
            raise ValueError("Confirm the destination tenant UUID explicitly")
        if args.action == "apply":
            if pkg["blockers"]:
                raise ValueError("Production blocked; inspect the private exception log")
            if pkg["cutoff"] != datetime.now(ZONE).date().isoformat():
                raise ValueError("Prepare and rehearse again for the agreed cutover date")
            certificate = read_json(proof)
            if certificate != {
                "hash": identity,
                "verified_twice": True,
                "rollback_checked": True,
            }:
                raise ValueError("Package differs from the rehearsed package")

    def still_current():
        if source_version(snapshot()) != pkg["source_hash"]:
            raise RuntimeError("Besmir changed; prepare and rehearse a fresh package")

    undo = args.action in ("undo-rehearsal", "rollback")
    if box == LIVE and not undo:
        still_current()
    if box == LIVE:
        print("Verified target backup:", backup(), flush=True)
    payload = {
        **pkg,
        "mode": "rollback" if undo else ("apply" if box == LIVE else "rehearse"),
        "hash": identity,
    }
    # The same payload is committed twice in the isolated clone; the second pass verifies the receipt and all row hashes.
    check = still_current if box == LIVE and not undo else lambda: None
    transact(box, payload, check)
    if args.action == "rehearse":
        transact(box, payload, check)
        private_json(proof, {"hash": identity, "verified_twice": True})
    if args.action == "apply" and source_version(snapshot()) != pkg["source_hash"]:
        raise RuntimeError(
            "Target committed; Besmir changed during handover. Review changes before publishing."
        )
    if args.action == "undo-rehearsal":
        after = target_state(box)
        if any(after[k] != pkg["baseline"][k] for k in ("appointments", "parties")):
            raise RuntimeError("Rehearsal rollback differs from initial target")
        if read_json(proof) != {"hash": identity, "verified_twice": True}:
            raise RuntimeError("Missing matching rehearsal receipt")
        private_json(proof, {"hash": identity, "verified_twice": True, "rollback_checked": True})
    print(args.action, identity, json.dumps(pkg["counts"], sort_keys=True))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["prepare", "rehearse", "undo-rehearsal", "apply", "rollback"])
    parser.add_argument("--run", required=True, help="New private package directory name for prepare")
    parser.add_argument("--cutoff")
    parser.add_argument("--from-date", help="Optional earliest appointment date (YYYY-MM-DD) to include")
    parser.add_argument("--confirm-tenant")
    args = parser.parse_args()
    if (
        not args.run.isascii()
        or not args.run.replace("-", "").isalnum()
        or len(args.run) > 80
        or args.run == "tools"
    ):
        parser.error("Invalid run name")
    os.umask(0o077)
    ROOT.mkdir(mode=0o700, parents=True, exist_ok=True)
    with (ROOT / ".transfer.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        run_action(args, ROOT / args.run)


if __name__ == "__main__":
    try:
        main()
    except (
        ValueError,
        RuntimeError,
        FileNotFoundError,
        subprocess.CalledProcessError,
    ) as e:
        sys.exit(str(e))
