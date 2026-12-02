"""Shape the reviewed transfer into CLinks rows. Never generate users or rights."""

from collections import defaultdict

from operations import canonical, read


def ref(kind, *keys):
    return canonical([kind, *keys])


class Rows:
    def __init__(self):
        self.tables = defaultdict(list)
        self.keys = set()
        self.edges = []
        self.assignees = {}

    def identity(self, kind, *parts):
        code = ref(kind, *parts)
        self.keys.add(code)
        return code

    def person(self, row, pid, client=False):
        first, last = row["first_name"], row["last_name"]
        self.tables["parties"].append(
            {
                "id": pid,
                "kind": "person",
                "display_name": " ".join(filter(None, (first, last))),
                "notes": row.get("notes", ""),
                "reminders": False,
                "archived": row.get("archived", False),
            }
        )
        self.tables["party_people"].append(
            {
                "id": pid,
                "party_id": pid,
                "first_name": first,
                "last_name": last,
                "salutation": row.get("salutation", ""),
            }
        )
        if client:
            status = (
                "ended"
                if row["archived"]
                else "inquiry"
                if "Neueintritt" in row.get("tags", [])
                else "active"
            )
            self.tables["party_roles"].append(
                {
                    "id": self.identity("client_role", pid),
                    "party_id": pid,
                    "role": "client",
                    "status": status,
                }
            )
            self.tables["client_facets"].append(
                {
                    "id": self.identity("client_facet", pid),
                    "party_id": pid,
                    "status": status,
                }
            )
        address = row.get("address")
        if address:
            self.tables["party_addresses"].append(
                dict(
                    **address,
                    id=self.identity("address", pid),
                    party_id=pid,
                    context="private",
                    is_primary=True,
                )
            )
        channels = set()
        for point in row.get("contact_points", []):
            channel = point["channel"]
            self.tables["party_contact_points"].append(
                dict(
                    **point,
                    id=self.identity("point", pid, channel, point["value"]),
                    party_id=pid,
                    context="private",
                    is_primary=channel not in channels,
                )
            )
            channels.add(channel)


def resolve_staff(plan, config, members):
    """Require confirmed source ID/name and the actual tenant membership with the expected role."""
    by_mail = {
        m["email"]: m
        for m in members
        if m["verified"] and m["status"] == "active" and not m["platform_access"]
    }
    bound = {}
    reserves = {}
    unresolved = []
    used = set()
    for emp in plan["staff"]:
        key, name = emp["source_id"], emp["name"]
        if emp["reserve"]:
            reserves[key] = name
            continue
        binding = config.get(key, {})
        member = by_mail.get(binding.get("email", "").casefold())
        role = binding.get("role")
        valid = member and (
            (role == "administrator" and member["kind"] == "administrator")
            or (role == "spitex.care" and member["template"] == "spitex.care")
        )
        if not valid or binding.get("name") != name or member["user_id"] in used:
            unresolved.append(key)
        else:
            bound[key] = member["user_id"]
            used.add(member["user_id"])
    return bound, reserves, unresolved


def stage(plan, bindings, members, cutoff):
    rows = Rows()
    assigned, reserve, unresolved = resolve_staff(plan, bindings, members)
    rows.assignees = assigned
    exceptions = list(plan["exceptions"])
    for sid in unresolved:
        exceptions.append(
            {
                "entity": "employee",
                "source_id": sid,
                "date": None,
                "reason": "verified_membership_required",
                "blocking": True,
            }
        )
    eligible_staff = assigned.keys() | reserve.keys()
    linked_clients = {
        a["client_id"] for a in plan["appointments"] if a["employee_id"] in eligible_staff
    }
    for c in plan["clients"]:
        if c["archived"] and c["source_id"] not in linked_clients:
            continue
        pid = rows.identity("client", c["source_id"])
        rows.person(c, pid, client=True)
        for rel in c["relations"]:
            rid = rows.identity("related_person", c["source_id"], rel["source_id"])
            rows.person(rel, rid)
            rows.tables["party_links"].append(
                {
                    "id": rows.identity("relation", pid, rid),
                    "party_id": pid,
                    "linked_party_id": rid,
                    "kind": rel["kind"],
                    "role": "client",
                    "note": rel["label"],
                }
            )
    for need in plan["needs"]:
        keep = (
            "title",
            "notes",
            "start_time",
            "duration_minutes",
            "starts_on",
            "ends_on",
            "weekdays",
            "arrival_window",
        )
        rows.tables["spitex_visit_needs"].append(
            dict(
                id=rows.identity("need", need["source_id"]),
                party_id=ref("client", need["client_id"]),
                **{k: need[k] for k in keep},
            )
        )
    for a in plan["appointments"]:
        sid, eid = a["source_id"], a["employee_id"]
        if eid not in assigned and eid not in reserve:
            exceptions.append(
                {
                    "entity": "appointment",
                    "source_id": sid,
                    "date": a["source_date"],
                    "reason": "assignee_membership_missing",
                    "blocking": a["source_date"] >= cutoff,
                }
            )
            continue
        aid = rows.identity("appointment", sid)
        item = dict(
            id=aid,
            party_id=ref("client", a["client_id"]),
            assignee_id=assigned.get(eid),
            series_id=ref("need", a["need_id"]) if a["need_id"] else None,
            kind="spitex",
            status="planned",
            published=False,
            **{k: a[k] for k in ("title", "notes", "location", "starts_at", "ends_at")},
        )
        if eid in reserve:
            item["reserve_state"] = "open"
            rows.tables["spitex_visit_reserves"].append(
                {"id": aid, "source_label": reserve[eid]}
            )
        rows.tables["appointments"].append(item)
        rows.edges.append(
            {
                "source_id": sid,
                "client": a["client_id"],
                "staff": eid,
                "need": a.get("raw_need_id"),
            }
        )
    return rows, exceptions


ID_FIELDS = {"id", "party_id", "linked_party_id", "series_id"}


def allocate(rows, registry, box):
    missing = sorted(rows.keys - registry.keys())
    if missing:
        ids = read(box, f"SELECT uuidv7() FROM generate_series(1,{len(missing)});")
        registry.update(zip(missing, ids, strict=True))
    return {k: registry[k] for k in sorted(rows.keys)}


def materialize(rows, ids, tenant):
    tables = {}
    for table, records in rows.tables.items():
        converted = []
        for record in records:
            converted.append(
                {
                    **{
                        k: (ids[v] if k in ID_FIELDS and v is not None else v)
                        for k, v in record.items()
                    },
                    "tenant_id": tenant,
                }
            )
        if len({r["id"] for r in converted}) != len(converted):
            raise ValueError("Duplicate target row: " + table)
        tables[table] = converted
    return tables
