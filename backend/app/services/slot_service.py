"""Pickup time slots (FR-22).

- 2-hour windows inside the shop's opening hours: 07:00-09:00, 09:00-11:00, ...
  (a window that would end after closing time is not offered)
- from today up to 7 days ahead
- a slot must start at least 2 hours from now (so same-day pickup is possible)
- no capacity limit in the MVP

All times here are Cambodia local time.
"""

from datetime import date, datetime, timedelta

from app.core.errors import AppError
from app.core.timeutil import CAMBODIA_TZ
from app.models import ShopOpeningHours

SLOT_LENGTH = timedelta(hours=2)
MIN_LEAD_TIME = timedelta(hours=2)
DAYS_AHEAD = 7

Slot = tuple[datetime, datetime]


def slots_for_day(hours: list[ShopOpeningHours], day: date) -> list[Slot]:
    today = next((h for h in hours if h.day_of_week == day.weekday()), None)
    if today is None or today.is_closed or today.open_time is None or today.close_time is None:
        return []
    start = datetime.combine(day, today.open_time, tzinfo=CAMBODIA_TZ)
    closing = datetime.combine(day, today.close_time, tzinfo=CAMBODIA_TZ)
    slots = []
    while start + SLOT_LENGTH <= closing:
        slots.append((start, start + SLOT_LENGTH))
        start += SLOT_LENGTH
    return slots


def available_slots(hours: list[ShopOpeningHours], now: datetime) -> list[tuple[date, list[Slot]]]:
    """Every day from today to today+7, with the slots still bookable."""
    now = now.astimezone(CAMBODIA_TZ)
    earliest = now + MIN_LEAD_TIME
    days = []
    for offset in range(DAYS_AHEAD + 1):
        day = now.date() + timedelta(days=offset)
        days.append((day, [s for s in slots_for_day(hours, day) if s[0] >= earliest]))
    return days


def find_slot(hours: list[ShopOpeningHours], start: datetime, now: datetime) -> Slot:
    """Return the slot that starts exactly at `start`, or refuse the booking."""
    local_start = start.astimezone(CAMBODIA_TZ)
    for day, slots in available_slots(hours, now):
        if day == local_start.date():
            for slot in slots:
                if slot[0] == local_start:
                    return slot
    raise AppError(
        422,
        "INVALID_PICKUP_SLOT",
        "That pickup time is not available. Choose a slot from the shop's pickup slots.",
    )
