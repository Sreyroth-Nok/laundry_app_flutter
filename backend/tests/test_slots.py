"""Pickup slots (FR-22), with a fixed 'now' so results don't depend on when tests run."""

from datetime import date, datetime, time, timedelta, timezone

import pytest

from app.core.errors import AppError
from app.core.timeutil import CAMBODIA_TZ
from app.models import ShopOpeningHours
from app.services.slot_service import available_slots, find_slot, slots_for_day

MONDAY = date(2026, 12, 21)
MON_10AM = datetime(2026, 12, 21, 10, 0, tzinfo=CAMBODIA_TZ)


def hours(open_t=time(7), close_t=time(19), closed_days=()) -> list[ShopOpeningHours]:
    return [
        ShopOpeningHours(day_of_week=d, is_closed=d in closed_days,
                         open_time=None if d in closed_days else open_t,
                         close_time=None if d in closed_days else close_t)
        for d in range(7)
    ]


def starts(slots) -> list[str]:
    return [f"{s:%H:%M}" for s, _ in slots]


def test_two_hour_windows_inside_opening_hours() -> None:
    assert starts(slots_for_day(hours(), MONDAY)) == ["07:00", "09:00", "11:00", "13:00", "15:00", "17:00"]
    # Closing at 18:30: 17:00-19:00 would end after closing, so it isn't offered.
    assert starts(slots_for_day(hours(close_t=time(18, 30)), MONDAY)) == ["07:00", "09:00", "11:00", "13:00", "15:00"]
    assert slots_for_day(hours(closed_days={0}), MONDAY) == []
    assert slots_for_day([], MONDAY) == []  # no hours set


def test_available_slots_need_two_hours_notice_and_cover_eight_days() -> None:
    days = available_slots(hours(), MON_10AM)
    assert [d for d, _ in days] == [MONDAY + timedelta(days=i) for i in range(8)]
    assert starts(days[0][1]) == ["13:00", "15:00", "17:00"]  # 11:00 is only 1 h away
    assert len(days[1][1]) == 6  # tomorrow: all slots


def test_find_slot_accepts_any_offset_for_the_same_moment() -> None:
    local = datetime(2026, 12, 22, 9, 0, tzinfo=CAMBODIA_TZ)
    same_in_utc = datetime(2026, 12, 22, 2, 0, tzinfo=timezone.utc)
    assert find_slot(hours(), local, MON_10AM) == find_slot(hours(), same_in_utc, MON_10AM)
    start, end = find_slot(hours(), local, MON_10AM)
    assert end - start == timedelta(hours=2)


@pytest.mark.parametrize(
    "start",
    [
        datetime(2026, 12, 21, 11, 0, tzinfo=CAMBODIA_TZ),  # less than 2 h from now
        datetime(2026, 12, 21, 7, 0, tzinfo=CAMBODIA_TZ),  # in the past
        datetime(2026, 12, 22, 9, 30, tzinfo=CAMBODIA_TZ),  # not a slot start
        datetime(2026, 12, 29, 9, 0, tzinfo=CAMBODIA_TZ),  # 8 days ahead
        datetime(2026, 12, 22, 19, 0, tzinfo=CAMBODIA_TZ),  # closing time
    ],
)
def test_find_slot_refuses_invalid_times(start) -> None:
    with pytest.raises(AppError) as err:
        find_slot(hours(), start, MON_10AM)
    assert err.value.code == "INVALID_PICKUP_SLOT"


def test_find_slot_refuses_a_closed_day() -> None:
    tuesday = datetime(2026, 12, 22, 9, 0, tzinfo=CAMBODIA_TZ)
    with pytest.raises(AppError):
        find_slot(hours(closed_days={1}), tuesday, MON_10AM)
