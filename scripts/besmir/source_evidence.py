"""Stable source keys, review evidence and canonical JSON for private packages."""

import hashlib
import json
import unicodedata


def canonical(value):
    return json.dumps(
        value,
        ensure_ascii=False,
        sort_keys=True,
        separators=(",", ":"),
        allow_nan=False,
    )


def digest(value):
    return hashlib.sha256(canonical(value).encode()).hexdigest()


def key(text):
    return " ".join(unicodedata.normalize("NFC", str(text or "")).casefold().split())


def need_key(client_id, raw_need_id):
    return canonical([client_id, raw_need_id])


def need_evidence(client, need):
    return {
        "need": need,
        "weekdays": client.get("weekdays"),
        "visitDurationMinutes": client.get("visitDurationMinutes"),
        "dailyVisitCount": client.get("dailyVisitCount"),
    }


def index_unique(rows, id_field):
    result = {}
    for row in rows:
        source_id = row[id_field]
        if not isinstance(source_id, str) or not source_id or source_id in result:
            raise ValueError("empty_or_duplicate_source_key")
        result[source_id] = row
    return result


def plain_text(value, limit):
    if not isinstance(value, str) or len(value) > limit:
        raise ValueError("invalid_reviewed_text")
    return value.strip()


def decision(reviews, source_id, evidence):
    result = reviews.get(source_id)
    if result is not None and result.get("expected_hash") != digest(evidence):
        raise ValueError("stale_review")
    return result
