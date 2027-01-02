#!/usr/bin/env python3
"""Read-only Besmir snapshot and private dirty-data audit helper for Homecare24.

Writes all raw records, source IDs and review scaffolds ONLY into private owner-only files
(0700 dirs / 0600 files). Stdout contains strictly aggregate non-PII counts.
"""

import argparse
import json
import os
import re
import sys
from collections import Counter
from datetime import date, datetime
from pathlib import Path
from zoneinfo import ZoneInfo

from activities import TASKS
from client_index import ClientIndex
from mapping import RESERVES
from operations import ROOT, private_json, snapshot
from source_evidence import digest, key, need_evidence, need_key
from transfer_dates import DAYS, calendar_day

ZONE = ZoneInfo("Europe/Zurich")
SALUTATION_RE = re.compile(r"^(frau|herrn?|fr\.|hr\.)\s+", re.IGNORECASE)
DIGIT_RE = re.compile(r"\d")
PUNCT_RE = re.compile(r"[\(\)\[\]/,;:+]")
PLZ_RE = re.compile(r"\b\d{4}\b")
KEYWORD_RE = re.compile(
    r"(medis?|medikament|spritze|insulin|duschen|einkauf|arzt|wund|pflege|strümpf|"
    r"kompression|abklärung|neueintritt|spital|ferien|pause|stopp|tot|verstorben|weg|"
    r"tel|07\d|0[1-9]\d)",
    re.IGNORECASE,
)


def classify_client(row):
    data = row.get("data") or {}
    name = (data.get("name") or "").strip()
    address = (data.get("address") or "").strip()
    notes = (data.get("notes") or "").strip()
    weekdays = data.get("weekdays") or []
    flags = []
    if SALUTATION_RE.match(name):
        flags.append("salutation_in_name")
    if DIGIT_RE.search(name):
        flags.append("digits_in_name")
    if PUNCT_RE.search(name):
        flags.append("punctuation_in_name")
    words = name.split()
    if len(words) <= 1:
        flags.append("single_word_name")
    elif len(words) >= 4:
        flags.append("four_or_more_words_in_name")
    if KEYWORD_RE.search(name):
        flags.append("keyword_in_name")
    if not address:
        flags.append("missing_address")
    elif not PLZ_RE.search(address):
        flags.append("address_without_plz")
    if notes:
        flags.append("notes_need_classification")
    if not weekdays:
        flags.append("empty_weekdays")

    salutation = ""
    remainder = name
    prefix = SALUTATION_RE.match(name)
    if prefix:
        salutation = "Frau" if key(prefix.group(1)) in ("frau", "fr.") else "Herr"
        remainder = name[prefix.end() :].strip()

    return {
        "source_id": row["id"],
        "expected_hash": digest(data),
        "flags": flags,
        "needs_count": len(data.get("visitNeeds") or []),
        "draft": {
            "source_id": row["id"],
            "expected_hash": digest(data),
            "salutation": salutation,
            "first_name": "",
            "last_name": "",
            "raw_name_hint_length": len(remainder),
            "address": None,
            "notes": "",
            "contact_points": [],
            "relations": [],
            "_approved": False,
        },
    }


def analyze_records(records, from_date):
    cutoff = calendar_day(from_date)
    clients = {}
    employees = {}
    appointments = []
    for row in records:
        entity = row.get("entity")
        if entity == "client":
            clients[row["id"]] = row
        elif entity == "employee":
            employees[row["id"]] = row
        elif entity == "appointment":
            appointments.append(row)

    index = ClientIndex(clients)
    active_clients = {cid: row for cid, row in sorted(clients.items()) if not row.get("deleted_at")}
    active_emps = {eid: row for eid, row in sorted(employees.items()) if not row.get("deleted_at")}

    client_findings = []
    flag_counts = Counter()
    need_drafts = []
    need_counts = Counter()
    for cid, row in active_clients.items():
        finding = classify_client(row)
        client_findings.append(
            {
                "source_id": finding["source_id"],
                "expected_hash": finding["expected_hash"],
                "flags": finding["flags"],
                "needs_count": finding["needs_count"],
            }
        )
        flag_counts.update(finding["flags"])
        data = row.get("data") or {}
        for raw in data.get("visitNeeds") or []:
            raw_id = raw.get("id")
            if not raw_id:
                need_counts["empty_need_id"] += 1
                continue
            label = (raw.get("label") or "").strip()
            if not label:
                need_counts["empty_label"] += 1
            elif key(label) in TASKS:
                need_counts["approved_label"] += 1
            else:
                need_counts["unapproved_label"] += 1
            evidence = need_evidence(data, raw)
            need_drafts.append(
                {
                    "source_id": need_key(cid, raw_id),
                    "client_id": cid,
                    "expected_hash": digest(evidence),
                    "raw_label_present": bool(label),
                    "duration_minutes": raw.get("durationMinutes"),
                    "weekdays": data.get("weekdays") or [],
                    "earliest_start": raw.get("earliestStart") or "",
                    "latest_start": raw.get("latestStart") or "",
                    "starts_on": None,
                    "ends_on": None,
                    "start_time": None,
                    "_approved": False,
                }
            )

    staff_template = {}
    reserves = []
    for eid, row in active_emps.items():
        data = row.get("data") or {}
        name = data.get("name") or ""
        if key(name) in RESERVES:
            reserves.append({"source_id": eid, "name": name})
        else:
            staff_template[eid] = {
                "name": name,
                "email": "",
                "role": "spitex.care",
                "source_role_present": bool((data.get("role") or "").strip()),
            }

    appt_counts = Counter()
    appt_findings = []
    for row in sorted(appointments, key=lambda r: r["id"]):
        if row.get("deleted_at"):
            continue
        data = row.get("data") or {}
        raw_date = data.get("date")
        try:
            day = calendar_day(raw_date)
        except ValueError:
            appt_counts["invalid_date"] += 1
            appt_findings.append(
                {"source_id": row["id"], "expected_hash": digest(data), "flags": ["invalid_date"]}
            )
            continue
        if day < cutoff:
            appt_counts["before_from_date"] += 1
            continue
        appt_counts["in_window"] += 1
        flags = []
        if data.get("day") and data.get("day") != DAYS[day.weekday()]:
            flags.append("weekday_mismatch")
        if not data.get("employeeId") or data.get("employeeId") not in active_emps:
            flags.append("missing_or_deleted_employee")
        if not data.get("start") or not data.get("end") or data.get("end") <= data.get("start"):
            flags.append("invalid_time_range")
        if not data.get("visitNeedId"):
            flags.append("missing_visit_need_id")
        try:
            resolved_cid = index.resolve_client(data, None)
            if clients[resolved_cid].get("deleted_at"):
                flags.append("archived_client")
        except ValueError as err:
            flags.append(str(err))
        if flags:
            appt_counts.update(flags)
            appt_findings.append(
                {
                    "source_id": row["id"],
                    "date": day.isoformat(),
                    "expected_hash": digest(data),
                    "flags": flags,
                }
            )

    summary = {
        "from_date": from_date,
        "active_clients": len(active_clients),
        "client_flags": dict(sorted(flag_counts.items())),
        "active_needs": len(need_drafts),
        "need_summary": dict(sorted(need_counts.items())),
        "regular_staff": len(staff_template),
        "reserve_staff": len(reserves),
        "appointments": dict(sorted(appt_counts.items())),
        "flagged_appointments": len(appt_findings),
    }
    report = {
        "summary": summary,
        "clients": client_findings,
        "appointments": appt_findings,
    }
    reviews_draft = {
        "from_date": from_date,
        "clients": [
            classify_client(row)["draft"]
            for row in active_clients.values()
        ],
        "needs": need_drafts,
        "appointments": [
            {
                "source_id": item["source_id"],
                "expected_hash": item["expected_hash"],
                "date": item.get("date"),
                "flags": item["flags"],
                "_approved": False,
            }
            for item in appt_findings
        ],
    }
    staff_doc = {"staff": staff_template, "reserves": reserves}
    return summary, report, reviews_draft, staff_doc


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--from-date", default=datetime.now(ZONE).date().isoformat())
    parser.add_argument("--snapshot", type=Path, help="Read records from an existing snapshot JSON file")
    parser.add_argument("--out", type=Path, help="Output directory for private audit files")
    args = parser.parse_args()
    date.fromisoformat(args.from_date)
    os.umask(0o077)

    if args.snapshot:
        records = json.loads(args.snapshot.read_text(encoding="utf-8"))
        out_dir = args.out or (args.snapshot.parent / f"audit-{args.from_date}")
    else:
        snap_dir = ROOT / "snapshots"
        snap_dir.mkdir(mode=0o700, parents=True, exist_ok=True)
        snap_path = snap_dir / f"{args.from_date}.json"
        records = snapshot()
        private_json(snap_path, records)
        out_dir = args.out or (ROOT / f"audit-{args.from_date}")

    out_dir.mkdir(mode=0o700, parents=True, exist_ok=True)
    summary, report, reviews_draft, staff_doc = analyze_records(records, args.from_date)
    private_json(out_dir / "cleanup-report.json", report)
    private_json(out_dir / "reviews.draft.json", reviews_draft)
    private_json(out_dir / "staff.template.json", staff_doc)
    # Only aggregate non-PII counts go to stdout.
    print(json.dumps(summary, ensure_ascii=False, sort_keys=True, indent=2))


if __name__ == "__main__":
    try:
        main()
    except (ValueError, RuntimeError, FileNotFoundError) as err:
        sys.exit(str(err))
