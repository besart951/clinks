"""Prepare an auditable package from source, review and target snapshots without database access."""

from collections import Counter

from mapping import build_plan, source_hash
from package_rows import allocate, materialize, stage
from source_evidence import digest
from staff_mapping import staff_checks


def source_version(records):
    # Moving the date selector in the legacy UI does not alter a care record.
    return digest([r for r in records if r["entity"] in ("client", "employee", "appointment")])


def review_queue(records, exceptions, cutoff):
    needed = {(e["entity"], e["source_id"]) for e in exceptions if e["blocking"]}
    needed.update(
        ("client", e["source_id"]) for e in exceptions if e["entity"] == "client_field" and e["blocking"]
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
        and (r["entity"] != "appointment" or (r["data"].get("date") or cutoff) >= cutoff)
    ]


def merge_reviews(reviews, verified_manual, names, manual):
    explicit = {c["source_id"]: c for c in reviews.get("clients", [])}
    if len(explicit) != len(reviews.get("clients", [])):
        raise ValueError("Duplicate client review")
    current_manual = [c for c in verified_manual if c["source_id"] not in explicit]
    return {
        **reviews,
        "clients": current_manual + list(explicit.values()),
        "names": names,
        "manual": manual,
    }


def preview_ids(manifest):
    preview = {"parties": [], "appointments": []}
    for kind, source_id, target_id in manifest["rows"]:
        table = {"client": "parties", "appointment": "appointments"}[kind]
        preview[table].append(target_id)
    return preview


def reconcile(records, rows, exceptions, before_from_date=()):
    active_appointments = {
        r["id"] for r in records if r["entity"] == "appointment" and r["deleted_at"] is None
    }
    mapped = {e["source_id"] for e in rows.edges}
    omitted = {e["source_id"] for e in exceptions if e["entity"] == "appointment"}
    historical = set(before_from_date)
    if (
        (mapped & omitted)
        or (mapped & historical)
        or (omitted & historical)
        or (mapped | omitted | historical != active_appointments)
    ):
        raise ValueError("Appointment reconciliation failed")
    return mapped, omitted


def package_counts(records, mapping, rows, cutoff, exceptions):
    before_from_date = mapping.get("excluded_before_from_date", [])
    mapped, omitted = reconcile(records, rows, exceptions, before_from_date)
    return {
        "source_active": dict(Counter(r["entity"] for r in records if not r["deleted_at"])),
        "source_deleted": dict(Counter(r["entity"] for r in records if r["deleted_at"])),
        "future_visits": sum(
            (r["data"].get("date") or "") >= cutoff
            for r in records
            if r["entity"] == "appointment" and not r["deleted_at"]
        ),
        "future_import_visits": sum(a["starts_at"][:10] >= cutoff for a in rows.tables["appointments"]),
        "eligible_visits": len(mapped) + len(omitted),
        "import_visits": len(mapped),
        "excluded_visits": len(omitted),
        "excluded_before_from_date": len(before_from_date),
        "import_clients": len(rows.tables["client_facets"]),
        "import_needs": len(mapping["needs"]),
        "draft_needs": len(mapping["need_drafts"]),
        "reserve_visits": len(rows.tables["spitex_visit_reserves"]),
        "blocking": sum(bool(e["blocking"]) for e in exceptions),
        "reasons": dict(sorted(Counter(e["reason"] for e in exceptions).items())),
    }


def prepare_package(
    *,
    tenant,
    version,
    cutoff,
    records,
    decisions,
    state,
    staff_config,
    manifest,
    registry,
    new_ids,
    activity_candidates,
    from_date=None,
):
    if manifest["tenant"] != tenant:
        raise ValueError("Preview manifest belongs to a different tenant")
    mapping = build_plan(records, cutoff=cutoff, decisions=decisions, from_date=from_date)
    rows, exceptions = stage(mapping, staff_config, state["members"], cutoff)
    counts = package_counts(records, mapping, rows, cutoff, exceptions)
    updated_registry = dict(registry)
    ids = allocate(rows, updated_registry, new_ids)
    package = {
        "tenant": tenant,
        "tool_version": version,
        "source_hash": source_version(records),
        "cutoff": cutoff,
        "from_date": from_date,
        "counts": counts,
        "blockers": counts["blocking"],
        "baseline": {k: state[k] for k in ("parties", "appointments")},
        "preview": preview_ids(manifest),
        "ids": ids,
        "staff_checks": staff_checks(rows.assignees, state["members"], staff_config),
        "tables": materialize(rows, ids, tenant),
        "exceptions": exceptions,
        "evidence": rows.edges,
        "need_drafts": mapping["need_drafts"],
    }
    review = {
        "exceptions": exceptions,
        "needs": mapping["need_drafts"],
        "inactive_clients": [
            {"source_id": c["source_id"], "last_activity_on": c["last_activity_on"]}
            for c in mapping["clients"]
            if c["inactive_three_months"]
        ],
        "activity_candidates": activity_candidates,
        "review_fields": review_queue(records, exceptions, cutoff),
    }
    return package, review, updated_registry
