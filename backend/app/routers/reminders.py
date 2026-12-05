from datetime import date

from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import Category, ItemStatus, Priority, Reminder, User
from ..schemas import ReminderCreate, ReminderOut, ReminderUpdate
from ..security import get_current_user
from ..services import items as svc
from ..services.recurrence import anchor_for
from ..services.timeutils import local_range, now_utc, trim_minute, user_tz
from .common import conflict, get_owned, like

router = APIRouter(prefix="/reminders", tags=["reminders"])


def to_out(r: Reminder) -> ReminderOut:
    out = ReminderOut.model_validate(r)
    out.overdue = svc.reminder_overdue(r, now_utc())
    return out


@router.get("", response_model=list[ReminderOut])
def list_reminders(
    q: str | None = None,
    category: Category | None = None,
    status_: str | None = Query(None, alias="status", pattern="^(pending|done|overdue)$"),
    priority: Priority | None = None,
    start: date | None = None,
    end: date | None = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    stmt = select(Reminder).where(Reminder.user_id == user.id)
    if q:
        stmt = stmt.where(or_(Reminder.title.ilike(like(q)), Reminder.description.ilike(like(q))))
    if category:
        stmt = stmt.where(Reminder.category == category)
    if priority:
        stmt = stmt.where(Reminder.priority == priority)
    if status_ == "overdue":
        stmt = stmt.where(Reminder.status == ItemStatus.pending, Reminder.remind_at <= now_utc())
    elif status_:
        stmt = stmt.where(Reminder.status == ItemStatus(status_))
    if start or end:
        lo, hi = local_range(start or date(1970, 1, 1), end or date(9998, 12, 31), user_tz(user))
        stmt = stmt.where(Reminder.remind_at >= lo, Reminder.remind_at < hi)
    return [to_out(r) for r in db.scalars(stmt.order_by(Reminder.remind_at))]


@router.post("", response_model=ReminderOut, status_code=status.HTTP_201_CREATED)
def create_reminder(body: ReminderCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    remind_at = trim_minute(body.remind_at)
    dup = svc.duplicate_reminder(db, user, body.title, remind_at)
    if dup:
        raise conflict("Já existe um lembrete igual para este horário", dup.id)
    r = Reminder(**body.model_dump(exclude={"remind_at"}), remind_at=remind_at, user_id=user.id)
    r.anchor_day = anchor_for(r.recurrence, remind_at.astimezone(user_tz(user)).date())
    db.add(r)
    db.flush()
    svc.log(db, user, "reminder", r.id, "created", f"Lembrete criado: {r.title}")
    db.commit()
    return to_out(r)


@router.get("/{item_id}", response_model=ReminderOut)
def get_reminder(item_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return to_out(get_owned(db, Reminder, item_id, user))


@router.patch("/{item_id}", response_model=ReminderOut)
def update_reminder(
    item_id: int, body: ReminderUpdate, user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    r = get_owned(db, Reminder, item_id, user)
    data = body.model_dump(exclude_unset=True)
    new_status = data.pop("status", None)
    if "remind_at" in data and data["remind_at"] is not None:
        data["remind_at"] = trim_minute(data["remind_at"])
    for k in ("title", "remind_at", "category", "priority", "recurrence"):
        if k in data and data[k] is None:
            data.pop(k)
    if "title" in data or "remind_at" in data:
        dup = svc.duplicate_reminder(db, user, data.get("title", r.title), data.get("remind_at", r.remind_at), r.id)
        if dup:
            raise conflict("Já existe um lembrete igual para este horário", dup.id)
    for k, v in data.items():
        setattr(r, k, v)
    r.anchor_day = anchor_for(r.recurrence, r.remind_at.astimezone(user_tz(user)).date())
    if new_status is not None and new_status != r.status:
        _set_status(db, user, r, new_status)
    db.commit()
    return to_out(r)


def _set_status(db: Session, user: User, r: Reminder, new_status: ItemStatus) -> None:
    r.status = new_status
    if new_status == ItemStatus.done:
        r.completed_at = now_utc()
        svc.log(db, user, "reminder", r.id, "completed", f"Lembrete concluído: {r.title}")
        svc.spawn_next(db, user, r)
    else:
        r.completed_at = None
        svc.log(db, user, "reminder", r.id, "reopened", f"Lembrete reaberto: {r.title}")


@router.post("/{item_id}/complete", response_model=ReminderOut)
def complete_reminder(item_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    r = get_owned(db, Reminder, item_id, user)
    if r.status != ItemStatus.done:
        _set_status(db, user, r, ItemStatus.done)
        db.commit()
    return to_out(r)


@router.delete("/{item_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_reminder(
    item_id: int,
    scope: str = Query("one", pattern="^(one|series)$"),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    r = get_owned(db, Reminder, item_id, user)
    svc.log(db, user, "reminder", r.id, "deleted", f"Lembrete excluído: {r.title}")
    svc.delete_item(db, user, r, scope)  # type: ignore[arg-type]
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
