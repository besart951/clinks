"""Reviewed people, contact channels and relationships. Keep annotations private."""

import re

from activities import TASKS
from source_evidence import decision, index_unique, key, plain_text

TITLE = re.compile(r"^(Frau|Herrn?|Fr\.|Hr\.)\s+", re.IGNORECASE)
WORD = re.compile(r"[^\W\d_]+(?:[-'’][^\W\d_]+)*\Z")


def clean_name(value):
    return (
        isinstance(value, str)
        and all(WORD.fullmatch(part) for part in value.split())
        and not TITLE.match(value + " ")
    )


def reviewed_names(value):
    first, last = value.get("first_name", ""), value.get("last_name", "")
    if (
        not clean_name(first)
        or not clean_name(last)
        or not (first.strip() or last.strip())
        or key(first + " " + last) in TASKS
    ):
        raise ValueError("invalid_reviewed_name")
    return first.strip(), last.strip()


def address_fields(value):
    if not value:
        return None
    if not isinstance(value, dict) or not all(isinstance(key, str) for key in value):
        raise ValueError("address_needs_review")
    addr = {f: plain_text(value.get(f, ""), 240) for f in ("street", "zip", "city", "country", "extra")}
    addr["house_number"] = plain_text(value.get("house_number", value.get("houseNumber", "")), 40)
    return addr if any(addr.values()) else None


def contact_points(rows):
    points = []
    for row in rows:
        channel, value = row["channel"], plain_text(row["value"], 240)
        if channel not in ("phone", "email") or not value:
            raise ValueError("invalid_reviewed_contact_point")
        points.append(
            {"channel": channel, "value": value, "label": plain_text(row.get("label", ""), 120)}
        )
    return points


def related_people(rows):
    people = []
    for relation_id, row in index_unique(rows, "source_id").items():
        first, last = reviewed_names(row)
        kind = row.get("kind")
        if kind not in ("relative", "emergency", "guardian"):
            raise ValueError("invalid_reviewed_relation")
        people.append(
            {
                "source_id": relation_id,
                "first_name": first,
                "last_name": last,
                "kind": kind,
                "label": plain_text(row.get("label", ""), 200),
                "contact_points": contact_points(row.get("contact_points", [])),
            }
        )
    return people


def map_client(row, reviews, report):
    cid, data = row["id"], row["data"]
    original = data.get("name", "")
    name = " ".join(original.split())
    prefix = TITLE.match(name)
    salutation = ""
    if prefix:
        salutation = "Frau" if key(prefix[1]) in ("frau", "fr.") else "Herr"
        name = name[prefix.end() :]
    reviewed = decision(reviews["clients"], cid, data)
    legacy = reviews["names"].get(cid, {})
    manual = reviews["manual"].get(cid, {})
    if reviewed:
        first, last = reviewed_names(reviewed)
        if "salutation" in reviewed:
            salutation = plain_text(reviewed["salutation"], 40)
    elif legacy.get("approved") is True and legacy.get("original") == original:
        first, last = reviewed_names(legacy)
    elif prefix and WORD.fullmatch(name) and key(name) not in TASKS:
        first, last = "", name
    else:
        raise ValueError("name_needs_review")
    # A preview annotation is not a general contact note. Explicit target fields
    # in a new review attest that every part of the current original was assessed.
    reviewed = reviewed or {}
    current_manual = manual if manual.get("original") == original else {}
    raw_address = data.get("address") or ""
    if "address" in reviewed:
        address = address_fields(reviewed["address"])
    elif raw_address:
        address = None
        report("client_field", cid, "address_needs_review", not row.get("deleted_at"))
    else:
        address = address_fields(current_manual.get("address"))
    if (data.get("notes") or current_manual.get("note")) and "notes" not in reviewed:
        report("client_field", cid, "classify_notes", not row.get("deleted_at"))
    return {
        "source_id": cid,
        "first_name": first,
        "last_name": last,
        "salutation": salutation,
        "archived": bool(row.get("deleted_at")),
        "address": address,
        "notes": plain_text(reviewed.get("notes", ""), 4000),
        "relations": related_people(reviewed.get("relations", [])),
        "contact_points": contact_points(reviewed.get("contact_points", [])),
        "tags": [current_manual["tag"]] if current_manual.get("tag") else [],
    }
