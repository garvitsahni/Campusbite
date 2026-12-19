"""Time helpers. Datetimes are naive UTC; campus wall-clock times use CAMPUS_TIMEZONE."""

from __future__ import annotations

from datetime import date, datetime, time, timezone
from zoneinfo import ZoneInfo

from app.config import get_settings


def now_utc() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None, microsecond=0)


def to_local(now_utc_value: datetime) -> datetime:
    return now_utc_value.replace(tzinfo=timezone.utc).astimezone(
        ZoneInfo(get_settings().campus_timezone)
    )


def ist_today(now_utc_value: datetime) -> date:
    return to_local(now_utc_value).date()


def meal_datetime_utc(meal_date: date, slot: str) -> datetime:
    """The meal's slot time on `meal_date`, interpreted in CAMPUS_TIMEZONE, as UTC."""
    hh, mm = (int(x) for x in get_settings().slot_times[slot].split(":"))
    local = datetime.combine(
        meal_date, time(hh, mm), tzinfo=ZoneInfo(get_settings().campus_timezone)
    )
    return local.astimezone(timezone.utc).replace(tzinfo=None)
