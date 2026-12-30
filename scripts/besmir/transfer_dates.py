"""Swiss service days and unambiguous appointment instants."""

import re
from calendar import monthrange
from datetime import date, datetime, time, timezone
from zoneinfo import ZoneInfo

ZONE = ZoneInfo("Europe/Zurich")
DAYS = ("mo", "di", "mi", "do", "fr", "sa", "so")
CLOCK = re.compile(r"(?:[01]\d|2[0-3]):[0-5]\d\Z")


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
