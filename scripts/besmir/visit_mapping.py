"""Map service requests and visits after checking the reviewed period and staff."""

from datetime import timedelta

from activities import activity_title
from source_evidence import decision, digest, need_evidence, need_key, plain_text
from transfer_dates import CLOCK, DAYS, calendar_day, local_date, local_slot


def map_need(client, raw, reviews):
    cid, data = client["id"], client["data"]
    raw_id = raw.get("id")
    nid = need_key(cid, raw_id)
    evidence = need_evidence(data, raw)
    review = decision(reviews, nid, evidence)
    config = review or {}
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
    title = activity_title(raw.get("label"), config)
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
        "expected_hash": digest(evidence),
        "start_time": None,
        "starts_on": None,
        "ends_on": None,
    }
    if not review:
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


def map_appointment(row, day, *, reviews, index, clients, employees, active_needs, cutoff):
    aid, data = row["id"], row["data"]
    if data.get("day") and data["day"] != DAYS[day.weekday()]:
        raise ValueError("weekday_mismatch")
    start, end = local_slot(day, data.get("start")), local_slot(day, data.get("end"))
    if end <= start:
        raise ValueError("end_before_or_at_start")
    review = decision(reviews, aid, data) or {}
    cid = index.resolve_client(data, review)
    client = index.clients[cid]
    deleted = local_date(client.get("deleted_at"))
    if deleted and (day >= cutoff or day > deleted):
        raise ValueError("client_archived_on_service_date")
    if cid not in clients:
        raise ValueError("unresolved_client_fields")
    eid = data.get("employeeId")
    staff = employees.get(eid)
    if not staff or staff.get("deleted_at"):
        raise ValueError("unresolved_staff")
    raw_need = data.get("visitNeedId")
    nid = need_key(cid, raw_need)
    scheduled = active_needs.get(nid)
    applies = (
        scheduled
        and scheduled["starts_on"] <= day.isoformat() <= scheduled["ends_on"]
        and day.isoweekday() in scheduled["weekdays"]
    )
    title = activity_title(data.get("visitNeedLabel"), review)
    if not title:
        raise ValueError("empty_activity")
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
        "notes": plain_text(review.get("notes", ""), 4000),
        "location": plain_text(data.get("clientAddress") or "", 1000),
        "source_start": data.get("sourceStart"),
        "source_end": data.get("sourceEnd"),
        "sort_order": data.get("sortOrder"),
    }
