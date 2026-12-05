"""Regras de recorrência.

Recorrências mensais/anuais preservam o "dia âncora": uma conta que vence dia 31
vence 28/29 em fevereiro e volta para 31 em março, sem deslizar para o dia 28.
Datetimes são avançados no fuso do usuário, para manter o horário local.
"""

from calendar import monthrange
from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from ..models import Recurrence


def add_months(d: date, months: int, anchor_day: int | None = None) -> date:
    total = d.month - 1 + months
    year, month = d.year + total // 12, total % 12 + 1
    day = min(anchor_day or d.day, monthrange(year, month)[1])
    return d.replace(year=year, month=month, day=day)


def next_date(d: date, rule: Recurrence, anchor_day: int | None = None) -> date:
    if rule == Recurrence.daily:
        return d + timedelta(days=1)
    if rule == Recurrence.weekly:
        return d + timedelta(weeks=1)
    if rule == Recurrence.monthly:
        return add_months(d, 1, anchor_day)
    if rule == Recurrence.yearly:
        return add_months(d, 12, anchor_day)
    raise ValueError("Item não é recorrente")


def next_datetime(dt: datetime, rule: Recurrence, tz: ZoneInfo, anchor_day: int | None = None) -> datetime:
    local = dt.astimezone(tz)
    nd = next_date(local.date(), rule, anchor_day)
    naive = datetime.combine(nd, local.time().replace(tzinfo=None))
    return naive.replace(tzinfo=tz).astimezone(timezone.utc)


def anchor_for(rule: Recurrence, d: date) -> int | None:
    return d.day if rule in (Recurrence.monthly, Recurrence.yearly) else None
