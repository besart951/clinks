"""Map a Besmir snapshot to source-keyed Homecare24 rows. This module performs no I/O.

All review inputs are private. New decisions live in lists named clients, appointments
and needs. They carry source_id and expected_hash (source_hash of the record data;
for a need, use need_evidence below). An appointment identity override also carries
client_id and client_hash. needs decisions supply start_time, starts_on and ends_on.
Legacy names require approved=true and the identical original string. Manual preview
rows and activity suggestions alone never authorise names, clinical notes or scheduling.
"""

import hashlib
import json
import re
import unicodedata
from calendar import monthrange
from collections import defaultdict
from datetime import date, datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo

ZONE = ZoneInfo("Europe/Zurich")
DAYS = ("mo", "di", "mi", "do", "fr", "sa", "so")
CLOCK = re.compile(r"(?:[01]\d|2[0-3]):[0-5]\d\Z")
TITLE = re.compile(r"^(Frau|Herrn?|Fr\.|Hr\.)\s+", re.IGNORECASE)
WORD = re.compile(r"[^\W\d_]+(?:[-'’][^\W\d_]+)*\Z")
RESERVES = {"springer", "springer 2"}
GENERIC = "Spitex-Einsatz"
# Only unequivocal task phrases from a dedicated task label are eligible. Other text
# remains available in the private source snapshot, including label text reused as names.
TASKS = {
    "medis richten",
    "medikamente richten",
    "medikamente vorbereiten",
    "medis vorbereiten",
    "medi richten",
    "medi vorbereiten",
    "arztbegleitung",
    "zum arzt begleiten",
    "einkaufen",
    "körperpflege",
    "wundversorgung",
    "grundpflege",
    "duschen",
    "kompressionsstrümpfe anziehen",
}


def key(text):
    return " ".join(unicodedata.normalize("NFC", str(text or "")).casefold().split())


def source_hash(data):
    encoded = json.dumps(data, sort_keys=True, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    return hashlib.sha256(encoded.encode()).hexdigest()


def need_key(client_id, raw_need_id):
    return json.dumps([client_id, raw_need_id], ensure_ascii=False, separators=(",", ":"))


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


def local_slot(day, clock):
    if not isinstance(clock, str) or not CLOCK.fullmatch(clock):
        raise ValueError("invalid_clock")
    naive = datetime.combine(day, time.fromisoformat(clock))
    candidates = {
        utc
        for fold in (0, 1)
        for utc in [naive.replace(tzinfo=ZONE, fold=fold).astimezone(timezone.utc)]
        if utc.astimezone(ZONE).replace(tzinfo=None) == naive
    }
    if len(candidates) != 1:
        raise ValueError("ambiguous_or_missing_local_time")
    return candidates.pop().astimezone(ZONE)


def calendar_day(value):
    if not isinstance(value, str) or not re.fullmatch(r"\d{4}-\d\d-\d\d", value):
        raise ValueError("invalid_source_date")
    try:
        return date.fromisoformat(value)
    except ValueError:
        raise ValueError("invalid_source_date") from None


def local_date(value):
    if not value:
        return None
    if len(value) == 10:
        return calendar_day(value)
    parsed = datetime.fromisoformat(value)
    if parsed.tzinfo is None:
        raise ValueError("timestamp_requires_offset")
    return parsed.astimezone(ZONE).date()


def three_months_before(day):
    month = (day.month - 4) % 12 + 1
    year = day.year - (day.month <= 3)
    return date(year, month, min(day.day, monthrange(year, month)[1]))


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


def plain_text(value, limit):
    if not isinstance(value, str) or len(value) > limit:
        raise ValueError("invalid_reviewed_text")
    return value.strip()


def address_fields(value):
    if not value:
        return None
    if not isinstance(value, dict):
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
        points.append({"channel": channel, "value": value, "label": plain_text(row.get("label", ""), 120)})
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


class Mapping:
    def __init__(self, records, cutoff, decisions):
        self.cutoff = calendar_day(cutoff)
        self.decisions = {
            k: index_unique(decisions.get(k, []), "source_id")
            for k in ("names", "manual", "clients", "appointments", "needs")
        }
        unknown = {
            r["entity"]
            for r in records
            if r["entity"] not in ("client", "appointment", "employee", "planner_settings")
        }
        if unknown:
            raise ValueError("unknown_source_entity")
        self.records = {
            kind: index_unique((r for r in records if r["entity"] == kind), "id")
            for kind in ("client", "employee", "appointment")
        }
        self.plan = {
            k: [] for k in ("clients", "staff", "needs", "need_drafts", "appointments", "exceptions")
        }
        self.identities = defaultdict(set)
        self.named = defaultdict(set)
        self.last_evidence = defaultdict(list)
        self.clients = {}
        self.used_clients = set()
        self.active_needs = {}
        for source_id, r in self.records["client"].items():
            name = key(r["data"].get("name"))
            if name:
                self.named[name].add(source_id)
            self.last_evidence[source_id].extend(
                d for d in (local_date(r.get("updated_at")), local_date(r.get("deleted_at"))) if d
            )
            for n in r["data"].get("visitNeeds") or []:
                if n.get("id"):
                    self.identities[n["id"]].add(source_id)

    def exception(self, entity, source_id, reason, blocking=False, day=None):
        self.plan["exceptions"].append(
            {"entity": entity, "source_id": source_id, "date": day, "reason": reason, "blocking": blocking}
        )

    def decision(self, kind, source_id, evidence):
        result = self.decisions[kind].get(source_id)
        if result is not None and result.get("expected_hash") != source_hash(evidence):
            raise ValueError("stale_review")
        return result

    def client(self, row):
        cid, data = row["id"], row["data"]
        original = data.get("name", "")
        name = " ".join(original.split())
        prefix = TITLE.match(name)
        salutation = ""
        if prefix:
            salutation = "Frau" if key(prefix[1]) in ("frau", "fr.") else "Herr"
            name = name[prefix.end() :]
        reviewed = self.decision("clients", cid, data)
        legacy = self.decisions["names"].get(cid, {})
        manual = self.decisions["manual"].get(cid, {})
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
            self.exception("client_field", cid, "address_needs_review", not row.get("deleted_at"))
        else:
            address = address_fields(current_manual.get("address"))
        if (data.get("notes") or current_manual.get("note")) and "notes" not in reviewed:
            self.exception("client_field", cid, "classify_notes", not row.get("deleted_at"))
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

    def need(self, client, raw):
        cid, data = client["id"], client["data"]
        raw_id = raw.get("id")
        nid = need_key(cid, raw_id)
        evidence = need_evidence(data, raw)
        decision = self.decision("needs", nid, evidence)
        config = decision or {}
        original_days = config.get("weekdays", data.get("weekdays") or [])
        weekdays = sorted(
            {
                DAYS.index(day) + 1 if day in DAYS else day
                for day in original_days
                if day in DAYS or type(day) is int and 1 <= day <= 7
            }
        )
        if len(weekdays) != len(set(original_days)):
            raise ValueError("invalid_weekdays")
        duration = config.get("duration_minutes", raw.get("durationMinutes"))
        earliest, latest = raw.get("earliestStart"), raw.get("latestStart")
        window = {"from": earliest, "to": latest} if earliest or latest else None
        if window and not (
            isinstance(earliest, str)
            and CLOCK.fullmatch(earliest)
            and isinstance(latest, str)
            and CLOCK.fullmatch(latest)
            and earliest <= latest
        ):
            raise ValueError("invalid_arrival_window")
        label = str(raw.get("label") or "").strip()
        title = plain_text(config.get("title", label if key(label) in TASKS else GENERIC), 200)
        if not title or type(duration) is not int or not 1 <= duration <= 1440:
            raise ValueError("invalid_visit_need")
        result = {
            "source_id": nid,
            "raw_need_id": raw_id,
            "client_id": cid,
            "title": title,
            "notes": plain_text(config.get("notes", ""), 4000),
            "duration_minutes": duration,
            "weekdays": weekdays,
            "arrival_window": window,
            "expected_hash": source_hash(evidence),
            "start_time": None,
            "starts_on": None,
            "ends_on": None,
        }
        if not decision:
            return result
        start, end = calendar_day(config.get("starts_on")), calendar_day(config.get("ends_on"))
        clock = config.get("start_time")
        if (
            not isinstance(clock, str)
            or not CLOCK.fullmatch(clock)
            or not 0 <= (end - start).days <= 92
            or not any(
                (start + timedelta(days=i)).isoweekday() in weekdays for i in range((end - start).days + 1)
            )
            or window
            and not earliest <= clock <= latest
        ):
            raise ValueError("invalid_reviewed_need_period")
        result.update(start_time=clock, starts_on=start.isoformat(), ends_on=end.isoformat())
        return result

    def prepare(self):
        for eid, row in sorted(self.records["employee"].items()):
            if not row.get("deleted_at"):
                name = row["data"].get("name", "")
                self.plan["staff"].append({"source_id": eid, "name": name, "reserve": key(name) in RESERVES})
        for cid, row in sorted(self.records["client"].items()):
            try:
                self.clients[cid] = self.client(row)
            except ValueError as e:
                if not row.get("deleted_at"):
                    self.exception("client", cid, str(e), True)
            if row.get("deleted_at"):
                continue
            seen = set()
            for raw in row["data"].get("visitNeeds") or []:
                nid = need_key(cid, raw.get("id"))
                if nid in seen or not raw.get("id"):
                    self.exception("need", nid, "duplicate_or_empty_need", True)
                    continue
                seen.add(nid)
                try:
                    result = self.need(row, raw)
                    if result["starts_on"] and cid in self.clients:
                        self.active_needs[nid] = result
                        self.plan["needs"].append(result)
                    else:
                        self.plan["need_drafts"].append(result)
                except ValueError as e:
                    self.exception("need", nid, str(e), True)

    def resolve_client(self, data, decision):
        if decision and "client_id" in decision:
            cid = decision["client_id"]
            client = self.records["client"].get(cid)
            if not client or decision.get("client_hash") != source_hash(client["data"]):
                raise ValueError("stale_client_review")
            return cid
        candidates = self.identities.get(data.get("visitNeedId"), set())
        if not candidates:
            # A reused name can point to an archived namesake. Require one name
            # across all source records and an independently matching civic address.
            named = self.named.get(key(data.get("clientName")), set())
            address = key(data.get("clientAddress"))
            if len(named) == 1 and re.search(r"[^\W\d_]{2,}", address) and re.search(r"\d", address):
                cid = next(iter(named))
                if address == key(self.records["client"][cid]["data"].get("address")):
                    return cid
            raise ValueError("no_unique_need")
        if len(candidates) != 1:
            raise ValueError("ambiguous_need")
        cid = next(iter(candidates))
        if cid not in self.named.get(key(data.get("clientName")), set()):
            raise ValueError("need_and_name_disagree")
        return cid

    def appointment(self, row, day):
        aid, data = row["id"], row["data"]
        if data.get("day") and data["day"] != DAYS[day.weekday()]:
            raise ValueError("weekday_mismatch")
        start, end = local_slot(day, data.get("start")), local_slot(day, data.get("end"))
        if end <= start:
            raise ValueError("end_before_or_at_start")
        decision = self.decision("appointments", aid, data) or {}
        cid = self.resolve_client(data, decision)
        client = self.records["client"][cid]
        deleted = local_date(client.get("deleted_at"))
        if deleted and (day >= self.cutoff or day > deleted):
            raise ValueError("client_archived_on_service_date")
        if cid not in self.clients:
            raise ValueError("unresolved_client_fields")
        eid = data.get("employeeId")
        staff = self.records["employee"].get(eid)
        if not staff or staff.get("deleted_at"):
            raise ValueError("unresolved_staff")
        raw_need = data.get("visitNeedId")
        nid = need_key(cid, raw_need)
        scheduled = self.active_needs.get(nid)
        applies = (
            scheduled
            and scheduled["starts_on"] <= day.isoformat() <= scheduled["ends_on"]
            and day.isoweekday() in scheduled["weekdays"]
        )
        label = str(data.get("visitNeedLabel") or "").strip()
        title = plain_text(decision.get("title", label if key(label) in TASKS else GENERIC), 200)
        if not title:
            raise ValueError("empty_activity")
        self.used_clients.add(cid)
        return {
            "source_id": aid,
            "client_id": cid,
            "employee_id": eid,
            "need_id": nid if applies else None,
            "raw_need_id": raw_need,
            "source_date": day.isoformat(),
            "starts_at": start.isoformat(),
            "ends_at": end.isoformat(),
            "title": title,
            "notes": plain_text(decision.get("notes", ""), 4000),
            "location": plain_text(data.get("clientAddress") or "", 1000),
            "source_start": data.get("sourceStart"),
            "source_end": data.get("sourceEnd"),
            "sort_order": data.get("sortOrder"),
        }

    def run(self):
        self.prepare()
        for aid, row in sorted(self.records["appointment"].items()):
            if row.get("deleted_at"):
                continue
            day = None
            try:
                day = calendar_day(row["data"].get("date"))
                # Activity of a namesake can only make our inactivity classification
                # more conservative. It never authorises an identity association.
                for cid in self.named.get(key(row["data"].get("clientName")), ()):
                    self.last_evidence[cid].append(day)
                    changed = local_date(row.get("updated_at"))
                    if changed:
                        self.last_evidence[cid].append(changed)
                self.plan["appointments"].append(self.appointment(row, day))
            except ValueError as e:
                self.exception(
                    "appointment",
                    aid,
                    str(e),
                    day is None or day >= self.cutoff,
                    day.isoformat() if day else None,
                )
        for cid, client in sorted(self.clients.items()):
            if client["archived"] and cid not in self.used_clients:
                continue
            latest = max(self.last_evidence[cid], default=None)
            client["last_activity_on"] = latest.isoformat() if latest else None
            client["inactive_three_months"] = bool(latest and latest <= three_months_before(self.cutoff))
            self.plan["clients"].append(client)
        for kind, entity in (("clients", "client"), ("appointments", "appointment")):
            for source_id in sorted(self.decisions[kind].keys() - self.records[entity].keys()):
                self.exception(entity, source_id, "unknown_reviewed_record", True)
        current_needs = {
            need_key(cid, raw_id)
            for raw_id, cids in self.identities.items()
            for cid in cids
            if not self.records["client"][cid].get("deleted_at")
        }
        for nid in sorted(self.decisions["needs"].keys() - current_needs):
            self.exception("need", nid, "unknown_reviewed_record", True)
        return self.plan


def build_plan(records, *, cutoff, decisions=None):
    """Return a deterministic private plan. Blocking exceptions prohibit promotion."""
    return Mapping(list(records), cutoff, decisions or {}).run()
