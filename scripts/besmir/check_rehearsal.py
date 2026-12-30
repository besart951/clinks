"""Test rollback/drift and the full relational import. Only runs in the labelled off-network copy."""

from uuid import uuid4

from operations import (
    SANDBOX,
    allocate_ids,
    ensure_sandbox,
    read,
    target_state,
    tenant_id,
    transact,
)
from package_rows import allocate, materialize, stage
from source_evidence import digest


def check():
    ensure_sandbox()
    tenant = tenant_id()
    baseline = target_state(SANDBOX)
    visit = {
        "source_id": "v",
        "client_id": "c",
        "employee_id": "r",
        "need_id": "need",
        "source_date": "2026-01-02",
        "title": "Medis richten",
        "notes": "",
        "location": "",
        "starts_at": "2026-01-02T09:00+01:00",
        "ends_at": "2026-01-02T09:20+01:00",
        "raw_need_id": "need",
    }
    plan = {
        "staff": [{"source_id": "r", "name": "Springer", "reserve": True}],
        "exceptions": [],
        "clients": [
            {
                "source_id": "c",
                "first_name": "Test",
                "last_name": "Klient",
                "salutation": "Herr",
                "archived": False,
                "notes": "",
                "address": {
                    "street": "Testgasse",
                    "house_number": "4",
                    "zip": "3000",
                    "city": "Bern",
                    "country": "CH",
                    "extra": "",
                },
                "relations": [
                    {
                        "source_id": "related",
                        "first_name": "Test",
                        "last_name": "Angehörige",
                        "label": "Bezugsperson",
                        "kind": "relative",
                        "contact_points": [
                            {
                                "channel": "phone",
                                "value": "+41 00 000 00 00",
                                "label": "Privat",
                            }
                        ],
                    }
                ],
            }
        ],
        "needs": [
            {
                "source_id": "need",
                "client_id": "c",
                "title": "Medis richten",
                "notes": "",
                "start_time": "09:00",
                "weekdays": [5],
                "duration_minutes": 20,
                "arrival_window": {"from": "08:45", "to": "09:15"},
                "starts_on": "2026-01-02",
                "ends_on": "2026-01-09",
            }
        ],
        "appointments": [visit],
    }
    rows, exceptions = stage(plan, {}, [], "2026-01-01")
    assert not exceptions
    ids = allocate(rows, {}, lambda count: allocate_ids(SANDBOX, count))
    tables = materialize(rows, ids, tenant)
    payload = {
        "tenant": tenant,
        "hash": digest(str(uuid4())),
        "mode": "rehearse",
        "source_hash": digest("synthetic"),
        "ids": ids,
        "counts": {},
        "blockers": 0,
        "tables": tables,
        "staff_checks": [],
        "preview": {"parties": [], "appointments": []},
        "baseline": {k: baseline[k] for k in ("parties", "appointments")},
    }

    def source_changed():
        raise ValueError("synthetic source change")

    try:
        transact(SANDBOX, payload, source_changed)
    except ValueError as err:
        assert str(err) == "synthetic source change"
    else:
        raise AssertionError("A changed source was committed")
    assert target_state(SANDBOX) == baseline
    transact(SANDBOX, payload, lambda: None)
    transact(SANDBOX, payload, lambda: None)
    vid = tables["appointments"][0]["id"]
    validated = read(
        SANDBOX,
        f"""SELECT count(*) FROM appointments a
        JOIN spitex_visit_needs n ON n.id=a.series_id AND n.party_id=a.party_id
        JOIN spitex_visit_reserves r ON r.id=a.id
        JOIN party_people p ON p.party_id=a.party_id
        JOIN party_links l ON l.party_id=a.party_id AND l.kind='relative'
        JOIN party_contact_points q ON q.party_id=l.linked_party_id AND q.channel='phone'
        JOIN party_addresses ad ON ad.party_id=a.party_id AND ad.house_number='4'
        WHERE a.id='{vid}' AND a.tenant_id='{tenant}' AND a.reserve_state='open'
        AND a.title=n.title AND NOT a.published AND a.assignee_id IS NULL AND p.salutation='Herr';""",
    )
    assert validated == ["1"], "Synthetic appointment, reserve, contact and visit need differ"
    assert len(target_state(SANDBOX)["appointments"]) == len(baseline["appointments"]) + 1
    transact(SANDBOX, {**payload, "mode": "rollback"}, lambda: None)
    assert target_state(SANDBOX) == baseline
    print(
        "Passed source-drift rollback, two identical commits, linked rows, draft visibility and scoped rollback"
    )


if __name__ == "__main__":
    check()
