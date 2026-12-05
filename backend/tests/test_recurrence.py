from datetime import date, datetime, timezone
from zoneinfo import ZoneInfo

from app.models import Recurrence
from app.services.recurrence import add_months, next_date, next_datetime

SP = ZoneInfo("America/Sao_Paulo")


def test_monthly_keeps_anchor_day_across_short_months():
    jan31 = date(2027, 1, 31)
    feb = next_date(jan31, Recurrence.monthly, anchor_day=31)
    assert feb == date(2027, 2, 28)
    mar = next_date(feb, Recurrence.monthly, anchor_day=31)
    assert mar == date(2027, 3, 31)


def test_leap_year_yearly():
    assert next_date(date(2028, 2, 29), Recurrence.yearly, anchor_day=29) == date(2029, 2, 28)


def test_add_months_crosses_year():
    assert add_months(date(2026, 12, 15), 1) == date(2027, 1, 15)


def test_daily_and_weekly():
    assert next_date(date(2026, 12, 31), Recurrence.daily) == date(2027, 1, 1)
    assert next_date(date(2026, 12, 31), Recurrence.weekly) == date(2027, 1, 7)


def test_next_datetime_preserves_local_wall_clock():
    # 09:00 em São Paulo (UTC-3) = 12:00 UTC
    start = datetime(2027, 1, 31, 12, 0, tzinfo=timezone.utc)
    nxt = next_datetime(start, Recurrence.monthly, SP, anchor_day=31)
    local = nxt.astimezone(SP)
    assert (local.year, local.month, local.day, local.hour, local.minute) == (2027, 2, 28, 9, 0)
