"""Regras de domínio compartilhadas: duplicidade, atrasos, recorrência e histórico."""

import unicodedata
from datetime import date, datetime
from typing import Literal

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..models import (
    ActivityLog,
    Appointment,
    ItemStatus,
    Payment,
    PaymentStatus,
    Recurrence,
    Reminder,
    Task,
    User,
)
from .recurrence import next_date, next_datetime
from .timeutils import trim_minute, user_tz

Recurring = Reminder | Task | Payment
DeleteScope = Literal["one", "series"]


def normalize(text: str) -> str:
    decomposed = unicodedata.normalize("NFKD", text)
    no_accents = "".join(c for c in decomposed if not unicodedata.combining(c))
    return " ".join(no_accents.casefold().split())


def brl(v) -> str:
    s = f"{v:,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")
    return f"R$ {s}"


def log(db: Session, user: User, entity_type: str, entity_id: int | None, action: str, summary: str) -> None:
    db.add(
        ActivityLog(
            user_id=user.id, entity_type=entity_type, entity_id=entity_id, action=action, summary=summary[:300]
        )
    )


# ---------- Atrasos ----------


def reminder_overdue(r: Reminder, now: datetime) -> bool:
    return r.status == ItemStatus.pending and r.remind_at <= now


def task_overdue(t: Task, now: datetime) -> bool:
    return t.status == ItemStatus.pending and t.due_at is not None and t.due_at < now


def payment_overdue(p: Payment, today: date) -> bool:
    return p.status == PaymentStatus.pending and p.due_date < today


# ---------- Duplicidade ----------


def _same(a: str, b: str) -> bool:
    return normalize(a) == normalize(b)


def duplicate_reminder(db: Session, user: User, title: str, remind_at: datetime, exclude_id: int | None = None):
    rows = db.scalars(
        select(Reminder).where(Reminder.user_id == user.id, Reminder.remind_at == trim_minute(remind_at))
    )
    return next((r for r in rows if r.id != exclude_id and _same(r.title, title)), None)


def duplicate_task(db: Session, user: User, title: str, due_at: datetime | None, exclude_id: int | None = None):
    q = select(Task).where(Task.user_id == user.id)
    if due_at is None:
        q = q.where(Task.due_at.is_(None), Task.status == ItemStatus.pending)
    else:
        q = q.where(Task.due_at == trim_minute(due_at))
    return next((t for t in db.scalars(q) if t.id != exclude_id and _same(t.title, title)), None)


def duplicate_payment(db: Session, user: User, payee: str, amount, due_date: date, exclude_id: int | None = None):
    rows = db.scalars(
        select(Payment).where(Payment.user_id == user.id, Payment.due_date == due_date, Payment.amount == amount)
    )
    return next((p for p in rows if p.id != exclude_id and _same(p.payee, payee)), None)


def duplicate_appointment(db: Session, user: User, title: str, starts_at: datetime, exclude_id: int | None = None):
    rows = db.scalars(
        select(Appointment).where(
            Appointment.user_id == user.id, Appointment.starts_at == trim_minute(starts_at)
        )
    )
    return next((a for a in rows if a.id != exclude_id and _same(a.title, title)), None)


# ---------- Recorrência ----------


def _date_attr(item: Recurring) -> str:
    return {Reminder: "remind_at", Task: "due_at", Payment: "due_date"}[type(item)]


def _next_value(user: User, item: Recurring):
    current = getattr(item, _date_attr(item))
    if isinstance(item, Payment):
        return next_date(current, item.recurrence, item.anchor_day)
    return next_datetime(current, item.recurrence, user_tz(user), item.anchor_day)


def is_latest_in_series(db: Session, item: Recurring) -> bool:
    model = type(item)
    col = getattr(model, _date_attr(item))
    latest = db.scalar(
        select(col).where(model.user_id == item.user_id, model.series_id == item.series_id).order_by(col.desc()).limit(1)
    )
    return latest is None or latest == getattr(item, _date_attr(item))


def spawn_next(db: Session, user: User, item: Recurring) -> Recurring | None:
    """Cria a próxima ocorrência de um item recorrente, se ainda não existir.

    A nova ocorrência sempre nasce pendente: nada é marcado como pago/concluído automaticamente.
    """
    if item.recurrence == Recurrence.none or getattr(item, _date_attr(item)) is None:
        return None
    model = type(item)
    attr = _date_attr(item)
    value = _next_value(user, item)
    exists = db.scalar(
        select(model.id).where(
            model.user_id == user.id, model.series_id == item.series_id, getattr(model, attr) == value
        )
    )
    if exists:
        return None

    common = dict(
        user_id=user.id,
        description=item.description,
        recurrence=item.recurrence,
        anchor_day=item.anchor_day,
        series_id=item.series_id,
    )
    if isinstance(item, Payment):
        new = Payment(
            **common,
            payee=item.payee,
            amount=item.amount,
            due_date=value,
            payment_method=item.payment_method,
            status=PaymentStatus.pending,
        )
    else:
        new = model(
            **common,
            title=item.title,
            category=item.category,
            priority=item.priority,
            status=ItemStatus.pending,
            **{attr: value},
        )
    db.add(new)
    db.flush()
    return new


def materialize_payments(db: Session, user: User, today: date, max_steps: int = 36) -> int:
    """Garante que cada série de pagamentos recorrentes tenha uma ocorrência em dia.

    Ocorrências vencidas permanecem como estão (atrasadas); apenas as próximas são criadas.
    """
    rows = db.scalars(
        select(Payment).where(Payment.user_id == user.id).order_by(Payment.series_id, Payment.due_date)
    ).all()
    latest: dict[str, Payment] = {}
    for p in rows:
        latest[p.series_id] = p
    created = 0
    try:
        for p in latest.values():
            steps = 0
            current = p
            while current.recurrence != Recurrence.none and current.due_date < today and steps < max_steps:
                nxt = spawn_next(db, user, current)
                if nxt is None:
                    break
                current, steps, created = nxt, steps + 1, created + 1
        if created:
            db.commit()
    except IntegrityError:
        # Outra requisição simultânea (ex.: painel e sino ao abrir o app) criou as mesmas ocorrências
        # primeiro. O resultado é o mesmo: descarta a tentativa e segue com o que está no banco.
        db.rollback()
        return 0
    return created


def delete_item(db: Session, user: User, item: Recurring, scope: DeleteScope) -> None:
    model = type(item)
    attr = _date_attr(item)
    current = getattr(item, attr)
    if scope == "series" and item.recurrence != Recurrence.none:
        siblings = db.scalars(select(model).where(model.user_id == user.id, model.series_id == item.series_id)).all()
        for s in siblings:
            value = getattr(s, attr)
            pending = s.status in (ItemStatus.pending, PaymentStatus.pending)
            if s.id == item.id or (pending and value is not None and current is not None and value >= current):
                db.delete(s)
            else:
                s.recurrence = Recurrence.none
        return
    # Excluir só esta ocorrência: se for a última da série, a série continua na próxima.
    if item.recurrence != Recurrence.none and is_latest_in_series(db, item):
        spawn_next(db, user, item)
    db.delete(item)
