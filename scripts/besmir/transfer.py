#!/usr/bin/env python3
"""Prepare an immutable package on debi, rehearse it, then promote exactly that package."""

import argparse
import fcntl
import hashlib
import json
import os
import subprocess
import sys
from collections import Counter
from datetime import date, datetime, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

from mapping import build_plan, source_hash
from operations import (
    LEGACY,
    LIVE,
    ROOT,
    SANDBOX,
    digest,
    ensure_sandbox,
    private_json,
    snapshot,
    target_state,
    tenant_id,
    transact,
)
from package_rows import allocate, materialize, stage

ZONE = ZoneInfo("Europe/Zurich")


def tool_version():
    folder = Path(__file__).parent
    files = [
        "operations.py",
        "package_rows.py",
        "transfer.py",
        "mapping.py",
        "load.sql",
    ]
    return digest(
        [hashlib.sha256((folder / name).read_bytes()).hexdigest() for name in files]
    )


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def optional(path, default):
    return read_json(path) if path.exists() else default


def source_version(records):
    # Moving the date selector in the legacy UI does not alter a care record.
    return digest(
        [r for r in records if r["entity"] in ("client", "employee", "appointment")]
    )


def review_queue(records, exceptions, cutoff):
    needed = {(e["entity"], e["source_id"]) for e in exceptions if e["blocking"]}
    needed.update(
        ("client", e["source_id"])
        for e in exceptions
        if e["entity"] == "client_field" and e["blocking"]
    )
    return [
        {
            "entity": r["entity"],
            "source_id": r["id"],
            "expected_hash": source_hash(r["data"]),
            "current": r["data"],
        }
        for r in records
        if not r["deleted_at"]
        and (r["entity"], r["id"]) in needed
        and (
            r["entity"] != "appointment" or (r["data"].get("date") or cutoff) >= cutoff
        )
    ]


def prepare(run, cutoff):
    date.fromisoformat(cutoff)
    tenant = tenant_id()
    records = snapshot()
    if {r["entity"] for r in records} - {
        "client",
        "employee",
        "appointment",
        "planner_settings",
    }:
        raise ValueError("Unexpected Besmir entity; review source coverage")
    state = target_state(LIVE)
    reviews = optional(ROOT / "reviews.json", {})
    verified_manual = optional(ROOT / "manual-recheck.json", {}).get("clients", [])
    explicit = {c["source_id"]: c for c in reviews.get("clients", [])}
    if len(explicit) != len(reviews.get("clients", [])):
        raise ValueError("Duplicate client review")
    current_manual = [c for c in verified_manual if c["source_id"] not in explicit]
    decisions = {
        **reviews,
        "clients": current_manual + list(explicit.values()),
        "names": read_json(LEGACY / "kontakt-namenszuordnung.json"),
        "manual": read_json(LEGACY / "kontakt-feldzuordnung-manuell.json"),
    }
    manifest = read_json(LEGACY / (tenant + ".json"))
    if manifest["tenant"] != tenant:
        raise ValueError("Preview manifest belongs to a different tenant")
    mapping = build_plan(records, cutoff=cutoff, decisions=decisions)
    staff_config = optional(ROOT / "staff.json", {})
    rows, exceptions = stage(mapping, staff_config, state["members"], cutoff)
    active_appointments = {
        r["id"]
        for r in records
        if r["entity"] == "appointment" and r["deleted_at"] is None
    }
    mapped = {e["source_id"] for e in rows.edges}
    omitted = {e["source_id"] for e in exceptions if e["entity"] == "appointment"}
    if mapped & omitted or mapped | omitted != active_appointments:
        raise ValueError("Appointment reconciliation failed")
    ids_path = ROOT / "ids.json"
    registry = optional(ids_path, {})
    ids = allocate(rows, registry, LIVE)
    private_json(ids_path, registry)
    held = {m["user_id"]: m for m in state["members"]}
    used_users = set(rows.assignees.values())
    by_email = {s["email"].casefold(): s for s in staff_config.values()}
    staff_checks = [
        {
            "user_id": u,
            "email": held[u]["email"],
            "role": by_email[held[u]["email"]]["role"],
        }
        for u in sorted(used_users)
    ]
    preview = {"parties": [], "appointments": []}
    for kind, source_id, target_id in manifest["rows"]:
        table = {"client": "parties", "appointment": "appointments"}[kind]
        preview[table].append(target_id)
    counts = {
        "source_active": dict(
            Counter(r["entity"] for r in records if not r["deleted_at"])
        ),
        "source_deleted": dict(
            Counter(r["entity"] for r in records if r["deleted_at"])
        ),
        "future_visits": sum(
            (r["data"].get("date") or "") >= cutoff
            for r in records
            if r["entity"] == "appointment" and not r["deleted_at"]
        ),
        "future_import_visits": sum(
            a["starts_at"][:10] >= cutoff for a in rows.tables["appointments"]
        ),
        "eligible_visits": len(active_appointments),
        "import_visits": len(mapped),
        "excluded_visits": len(omitted),
        "import_clients": len(rows.tables["client_facets"]),
        "import_needs": len(mapping["needs"]),
        "draft_needs": len(mapping["need_drafts"]),
        "reserve_visits": len(rows.tables["spitex_visit_reserves"]),
        "blocking": sum(bool(e["blocking"]) for e in exceptions),
        "reasons": dict(sorted(Counter(e["reason"] for e in exceptions).items())),
    }
    package = {
        "tenant": tenant,
        "tool_version": tool_version(),
        "source_hash": source_version(records),
        "cutoff": cutoff,
        "counts": counts,
        "blockers": counts["blocking"],
        "baseline": {k: state[k] for k in ("parties", "appointments")},
        "preview": preview,
        "ids": ids,
        "staff_checks": staff_checks,
        "tables": materialize(rows, ids, tenant),
        "exceptions": exceptions,
        "evidence": rows.edges,
        "need_drafts": mapping["need_drafts"],
    }
    run.mkdir(mode=0o700, parents=False, exist_ok=False)
    private_json(run / "package.json", package)
    private_json(
        run / "review.json",
        {
            "exceptions": exceptions,
            "needs": mapping["need_drafts"],
            "inactive_clients": [
                {"source_id": c["source_id"], "last_activity_on": c["last_activity_on"]}
                for c in mapping["clients"]
                if c["inactive_three_months"]
            ],
            "activity_candidates": optional(
                LEGACY / "taetigkeiten-vorschlaege.json", {}
            ),
            "review_fields": review_queue(records, exceptions, cutoff),
        },
    )
    print(json.dumps(counts, sort_keys=True))


def backup():
    folder = Path("/var/backups/clinks")
    folder.mkdir(mode=0o700, exist_ok=True)
    name = (
        "before-homecare-transfer-"
        + datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
        + ".dump"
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
        return prepare(run, args.cutoff)
    pkg = read_json(run / "package.json")
    if pkg["tenant"] != tenant_id():
        raise ValueError("This package belongs to a different pinned tenant")
    if pkg["tool_version"] != tool_version():
        raise ValueError(
            "Transfer implementation changed; prepare and rehearse a new package"
        )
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
                raise ValueError(
                    "Production blocked; inspect the private exception log"
                )
            if pkg["cutoff"] != datetime.now(ZONE).date().isoformat():
                raise ValueError(
                    "Prepare and rehearse again for the agreed cutover date"
                )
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
        private_json(
            proof, {"hash": identity, "verified_twice": True, "rollback_checked": True}
        )
    print(args.action, identity, json.dumps(pkg["counts"], sort_keys=True))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "action", choices=["prepare", "rehearse", "undo-rehearsal", "apply", "rollback"]
    )
    parser.add_argument(
        "--run", required=True, help="New private package directory name for prepare"
    )
    parser.add_argument("--cutoff")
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
