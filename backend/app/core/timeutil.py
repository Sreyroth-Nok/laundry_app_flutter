"""Cambodia time (PRD 8.5: store UTC, show Asia/Phnom_Penh).

Cambodia is UTC+7 all year (no daylight saving), so a fixed offset is exact
and avoids needing the tzdata package on Windows.

The database stores naive datetimes that are always UTC.
"""

from datetime import date, datetime, time, timedelta, timezone

CAMBODIA_TZ = timezone(timedelta(hours=7), "Asia/Phnom_Penh")


def now_local() -> datetime:
    return datetime.now(CAMBODIA_TZ)


def to_db(moment: datetime) -> datetime:
    """Timezone-aware datetime -> naive UTC for the database."""
    return moment.astimezone(timezone.utc).replace(tzinfo=None)


def from_db(stored: datetime) -> datetime:
    """Naive UTC from the database -> aware Cambodia time."""
    return stored.replace(tzinfo=timezone.utc).astimezone(CAMBODIA_TZ)


def local_day_start_db(day: date) -> datetime:
    """Midnight of a Cambodian calendar day, as naive UTC (for date-range filters)."""
    return to_db(datetime.combine(day, time(0), tzinfo=CAMBODIA_TZ))
