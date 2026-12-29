"""Visão consolidada: estado da esfera, painel, notificações e calendário.

Tudo é calculado a partir dos dados reais do usuário.
"""

from datetime import date, datetime, timedelta
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from ..models import (
    Appointment,
    ItemStatus,
    NotificationDismissal,
    Payment,
    PaymentStatus,
    Priority,
    Purchase,
    Reminder,
    Task,
    User,
)
from ..schemas import (
    AgendaItem,
    DashboardCounts,
    DashboardOut,
    NotificationOut,
    SphereState,
)
from . import items as svc
from . import purchases
from .timeutils import local_range, now_utc, today_for, user_tz

PRIORITY_RANK = {Priority.high: 0, Priority.medium: 1, Priority.low: 2, None: 3}
NEAR_WINDOW = timedelta(hours=24)


def plural(n: int, singular: str, plural_: str) -> str:
    return f"{n} {singular if n == 1 else plural_}"


# ---------- Conversões ----------


def reminder_item(r: Reminder, now: datetime) -> AgendaItem:
    return AgendaItem(
        type="reminder", id=r.id, title=r.title, subtitle=r.category.value, when=r.remind_at,
        priority=r.priority, overdue=svc.reminder_overdue(r, now), done=r.status == ItemStatus.done,
    )


def task_item(t: Task, now: datetime) -> AgendaItem:
    return AgendaItem(
        type="task", id=t.id, title=t.title, subtitle=t.category.value, when=t.due_at,
        priority=t.priority, overdue=svc.task_overdue(t, now), done=t.status == ItemStatus.done,
    )


def payment_item(p: Payment, today: date) -> AgendaItem:
    return AgendaItem(
        type="payment", id=p.id, title=p.payee, subtitle=p.description, date=p.due_date, all_day=True,
        overdue=svc.payment_overdue(p, today), done=p.status == PaymentStatus.paid, amount=p.amount,
        purchase_id=p.purchase_id,
    )


def appointment_item(a: Appointment, now: datetime) -> AgendaItem:
    return AgendaItem(
        type="appointment", id=a.id, title=a.title, subtitle=a.location, when=a.starts_at,
        done=(a.ends_at or a.starts_at) < now,
    )


def _sort_key(item: AgendaItem, user: User):
    if item.when is not None:
        moment = item.when
    else:
        # Pagamentos (dia inteiro) são ordenados pelo início do dia local.
        moment = local_range(item.date, item.date, user_tz(user))[0]  # type: ignore[arg-type]
    return (not item.overdue, moment, PRIORITY_RANK[item.priority])


# ---------- Coleta ----------


class Snapshot:
    """Carrega os itens pendentes uma vez e expõe recortes úteis."""

    def __init__(self, db: Session, user: User):
        self.user = user
        self.now = now_utc()
        self.today = today_for(user, self.now)
        svc.materialize_payments(db, user, self.today)
        uid = user.id
        self.reminders = db.scalars(
            select(Reminder).where(Reminder.user_id == uid, Reminder.status == ItemStatus.pending)
        ).all()
        self.tasks = db.scalars(select(Task).where(Task.user_id == uid, Task.status == ItemStatus.pending)).all()
        self.payments = db.scalars(
            select(Payment)
            .where(Payment.user_id == uid, Payment.status == PaymentStatus.pending)
            .options(selectinload(Payment.purchase))
        ).all()
        self.appointments = db.scalars(
            select(Appointment)
            .where(Appointment.user_id == uid, Appointment.starts_at >= self.now)
            .order_by(Appointment.starts_at)
        ).all()

    # atrasados
    @property
    def overdue_payments(self):
        return [p for p in self.payments if svc.payment_overdue(p, self.today)]

    @property
    def overdue_tasks(self):
        return [t for t in self.tasks if svc.task_overdue(t, self.now)]

    @property
    def overdue_reminders(self):
        return [r for r in self.reminders if svc.reminder_overdue(r, self.now)]

    # próximos (janela = antecedência configurada, com no mínimo 24h para a esfera)
    def soon_payments(self):
        limit = self.today + timedelta(days=max(self.user.settings.payment_lead_days, 1))
        return [p for p in self.payments if self.today <= p.due_date <= limit]

    def soon_tasks(self):
        limit = self.now + max(timedelta(hours=self.user.settings.task_lead_hours), NEAR_WINDOW)
        return [t for t in self.tasks if t.due_at and self.now <= t.due_at <= limit]

    def soon_reminders(self):
        limit = self.now + max(timedelta(minutes=self.user.settings.reminder_lead_minutes), NEAR_WINDOW)
        return [r for r in self.reminders if self.now < r.remind_at <= limit]

    def soon_appointments(self):
        limit = self.now + max(timedelta(minutes=self.user.settings.appointment_lead_minutes), NEAR_WINDOW)
        return [a for a in self.appointments if a.starts_at <= limit]


def sphere_state(s: Snapshot) -> SphereState:
    reasons: list[str] = []
    op, ot, orr = s.overdue_payments, s.overdue_tasks, s.overdue_reminders
    if op:
        reasons.append(plural(len(op), "pagamento atrasado", "pagamentos atrasados"))
    if ot:
        reasons.append(plural(len(ot), "tarefa atrasada", "tarefas atrasadas"))
    if orr:
        reasons.append(plural(len(orr), "lembrete não concluído", "lembretes não concluídos"))
    if reasons:
        return SphereState(state="critical", reasons=reasons)

    sp, st, sr, sa = s.soon_payments(), s.soon_tasks(), s.soon_reminders(), s.soon_appointments()
    if sp:
        reasons.append(plural(len(sp), "pagamento vence em breve", "pagamentos vencem em breve"))
    if st:
        reasons.append(plural(len(st), "tarefa com prazo próximo", "tarefas com prazo próximo"))
    if sr:
        reasons.append(plural(len(sr), "lembrete nas próximas horas", "lembretes nas próximas horas"))
    if sa:
        reasons.append(plural(len(sa), "compromisso se aproximando", "compromissos se aproximando"))
    if reasons:
        return SphereState(state="attention", reasons=reasons)
    return SphereState(state="normal", reasons=["Nada esquecido por aqui."])


def dashboard(db: Session, user: User) -> DashboardOut:
    s = Snapshot(db, user)
    now, today = s.now, s.today
    horizon = today + timedelta(days=30)

    upcoming_payments = sorted(
        (p for p in s.payments if today <= p.due_date <= horizon), key=lambda p: (p.due_date, p.id)
    )
    upcoming_appts = [a for a in s.appointments if a.starts_at.astimezone(user_tz(user)).date() <= horizon]
    important_reminders = [r for r in s.reminders if r.priority == Priority.high]
    overdue_total = len(s.overdue_payments) + len(s.overdue_tasks) + len(s.overdue_reminders)

    # "Não se esqueça!": atrasados primeiro, depois o que está próximo (72h) e o que é importante.
    near = now + timedelta(hours=72)
    candidates: list[AgendaItem] = []
    candidates += [payment_item(p, today) for p in s.payments if p.due_date <= today + timedelta(days=3)]
    candidates += [task_item(t, now) for t in s.tasks if t.due_at and t.due_at <= near]
    candidates += [
        task_item(t, now) for t in s.tasks
        if t.priority == Priority.high and (t.due_at is None or near < t.due_at <= now + timedelta(days=7))
    ]
    candidates += [
        reminder_item(r, now) for r in s.reminders
        if r.remind_at <= near or (r.priority == Priority.high and r.remind_at <= now + timedelta(days=7))
    ]
    candidates += [appointment_item(a, now) for a in s.appointments if a.starts_at <= near]
    dont_forget = sorted(candidates, key=lambda i: _sort_key(i, user))[:6]

    open_tasks = sorted((task_item(t, now) for t in s.tasks), key=lambda i: _task_key(i, user))[:5]

    return DashboardOut(
        sphere=sphere_state(s),
        counts=DashboardCounts(
            pending_tasks=len(s.tasks),
            upcoming_payments=len(upcoming_payments),
            upcoming_appointments=len(upcoming_appts),
            important_reminders=len(important_reminders),
            overdue=overdue_total,
        ),
        upcoming_payments_total=sum((p.amount for p in upcoming_payments), Decimal("0")),
        dont_forget=dont_forget,
        next_payments=[payment_item(p, today) for p in upcoming_payments[:5]],
        next_appointments=[appointment_item(a, now) for a in s.appointments[:5]],
        open_tasks=open_tasks,
        today=today,
    )


def _task_key(i: AgendaItem, user: User):
    if i.when is None:
        return (1, PRIORITY_RANK[i.priority], datetime.max.replace(tzinfo=user_tz(user)))
    return (0, 0 if i.overdue else 1, i.when)


# ---------- Notificações ----------


def _days_msg(delta_days: int) -> str:
    if delta_days == 0:
        return "Vence hoje"
    if delta_days == 1:
        return "Vence amanhã"
    if delta_days > 1:
        return f"Vence em {delta_days} dias"
    n = -delta_days
    return f"Atrasado há {plural(n, 'dia', 'dias')}"


def _until_msg(target: datetime, now: datetime, verb: str) -> str:
    minutes = int((target - now).total_seconds() // 60)
    if minutes < 0:
        hours = -minutes // 60
        if hours < 1:
            return "Atrasado"
        if hours < 48:
            return f"Atrasado há {plural(hours, 'hora', 'horas')}"
        return f"Atrasado há {plural(hours // 24, 'dia', 'dias')}"
    if minutes < 60:
        return f"{verb} em {plural(max(minutes, 1), 'minuto', 'minutos')}"
    hours = minutes // 60
    if hours < 48:
        return f"{verb} em {plural(hours, 'hora', 'horas')}"
    return f"{verb} em {plural(hours // 24, 'dia', 'dias')}"


def notifications(db: Session, user: User) -> list[NotificationOut]:
    s = Snapshot(db, user)
    st = user.settings
    now, today = s.now, s.today
    out: list[NotificationOut] = []

    for p in s.payments:
        delta = (p.due_date - today).days
        if delta <= st.payment_lead_days:
            level = "overdue" if delta < 0 else "upcoming"
            out.append(NotificationOut(
                key=f"payment:{p.id}:{level}:{p.due_date.isoformat()}", level=level, type="payment", id=p.id,
                title=f"Pagamento: {p.payee}", message=f"{_days_msg(delta)} · {svc.brl(p.amount)}" + (f" · {p.purchase.responsible}" if p.purchase else ""),
                purchase_id=p.purchase_id,
            ))
    for t in s.tasks:
        if t.due_at and t.due_at <= now + timedelta(hours=st.task_lead_hours):
            level = "overdue" if t.due_at < now else "upcoming"
            out.append(NotificationOut(
                key=f"task:{t.id}:{level}:{t.due_at.isoformat()}", level=level, type="task", id=t.id,
                title=f"Tarefa: {t.title}", message=_until_msg(t.due_at, now, "Prazo"), when=t.due_at,
            ))
    for r in s.reminders:
        if r.remind_at <= now + timedelta(minutes=st.reminder_lead_minutes):
            level = "overdue" if r.remind_at <= now else "upcoming"
            out.append(NotificationOut(
                key=f"reminder:{r.id}:{level}:{r.remind_at.isoformat()}", level=level, type="reminder", id=r.id,
                title=r.title, message="Não se esqueça!" if level == "overdue" else _until_msg(r.remind_at, now, "Lembrete"),
                when=r.remind_at,
            ))
    for a in s.appointments:
        if a.starts_at <= now + timedelta(minutes=st.appointment_lead_minutes):
            out.append(NotificationOut(
                key=f"appointment:{a.id}:upcoming:{a.starts_at.isoformat()}", level="upcoming", type="appointment",
                id=a.id, title=f"Compromisso: {a.title}",
                message=_until_msg(a.starts_at, now, "Começa") + (f" · {a.location}" if a.location else ""),
                when=a.starts_at,
            ))

    dismissed = set(db.scalars(select(NotificationDismissal.key).where(NotificationDismissal.user_id == user.id)))
    out = [n for n in out if n.key not in dismissed]
    out.sort(key=lambda n: (n.level != "overdue", n.when or now))
    return out


# ---------- Calendário e busca ----------


def calendar(db: Session, user: User, start: date, end: date) -> list[AgendaItem]:
    now, today = now_utc(), today_for(user)
    svc.materialize_payments(db, user, today)
    lo, hi = local_range(start, end, user_tz(user))
    uid = user.id
    items: list[AgendaItem] = []
    items += [reminder_item(r, now) for r in db.scalars(
        select(Reminder).where(Reminder.user_id == uid, Reminder.remind_at >= lo, Reminder.remind_at < hi))]
    items += [task_item(t, now) for t in db.scalars(
        select(Task).where(Task.user_id == uid, Task.due_at >= lo, Task.due_at < hi))]
    items += [payment_item(p, today) for p in db.scalars(
        select(Payment).where(Payment.user_id == uid, Payment.due_date >= start, Payment.due_date <= end))]
    items += [appointment_item(a, now) for a in db.scalars(
        select(Appointment).where(Appointment.user_id == uid, Appointment.starts_at >= lo, Appointment.starts_at < hi))]
    items.sort(key=lambda i: _sort_key(i, user)[1:])
    return items


def search(db: Session, user: User, q: str, limit: int = 30) -> list[AgendaItem]:
    from ..routers.common import like

    pattern = like(q)
    now, today = now_utc(), today_for(user)
    uid = user.id
    items: list[AgendaItem] = []
    items += [reminder_item(r, now) for r in db.scalars(
        select(Reminder).where(Reminder.user_id == uid, Reminder.title.ilike(pattern)).limit(limit))]
    items += [task_item(t, now) for t in db.scalars(
        select(Task).where(Task.user_id == uid, Task.title.ilike(pattern)).limit(limit))]
    items += [payment_item(p, today) for p in db.scalars(
        select(Payment).where(Payment.user_id == uid, Payment.purchase_id.is_(None), Payment.payee.ilike(pattern))
        .order_by(Payment.due_date.desc()).limit(limit))]
    # Uma linha por compra (a próxima parcela), em vez de repetir todas as parcelas.
    items += [payment_item(purchases.next_open(c) or c.installments[-1], today) for c in db.scalars(
        select(Purchase).where(Purchase.user_id == uid, Purchase.title.ilike(pattern))
        .options(selectinload(Purchase.installments)).limit(limit))]
    items += [appointment_item(a, now) for a in db.scalars(
        select(Appointment).where(Appointment.user_id == uid, Appointment.title.ilike(pattern)).limit(limit))]
    items.sort(key=lambda i: (i.done, _sort_key(i, user)[1]))
    return items[:limit]
