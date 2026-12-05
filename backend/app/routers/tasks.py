from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import Category, ItemStatus, Priority, Recurrence, Task, User
from ..schemas import TaskCreate, TaskOut, TaskUpdate
from ..security import get_current_user
from ..services import items as svc
from ..services.recurrence import anchor_for
from ..services.timeutils import local_range, now_utc, trim_minute, user_tz
from .common import conflict, get_owned, like

router = APIRouter(prefix="/tasks", tags=["tasks"])

DUP_MSG = "Já existe uma tarefa igual com este prazo"


def to_out(t: Task) -> TaskOut:
    out = TaskOut.model_validate(t)
    out.overdue = svc.task_overdue(t, now_utc())
    return out


def _anchor(user: User, t: Task) -> int | None:
    return anchor_for(t.recurrence, t.due_at.astimezone(user_tz(user)).date()) if t.due_at else None


@router.get("", response_model=list[TaskOut])
def list_tasks(
    q: str | None = None,
    category: Category | None = None,
    status_: str | None = Query(None, alias="status", pattern="^(pending|done|overdue)$"),
    priority: Priority | None = None,
    start: date | None = None,
    end: date | None = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    stmt = select(Task).where(Task.user_id == user.id)
    if q:
        stmt = stmt.where(or_(Task.title.ilike(like(q)), Task.description.ilike(like(q))))
    if category:
        stmt = stmt.where(Task.category == category)
    if priority:
        stmt = stmt.where(Task.priority == priority)
    if status_ == "overdue":
        stmt = stmt.where(Task.status == ItemStatus.pending, Task.due_at.is_not(None), Task.due_at < now_utc())
    elif status_:
        stmt = stmt.where(Task.status == ItemStatus(status_))
    if start or end:
        lo, hi = local_range(start or date(1970, 1, 1), end or date(9998, 12, 31), user_tz(user))
        stmt = stmt.where(Task.due_at >= lo, Task.due_at < hi)
    # Tarefas com prazo primeiro (mais próximos antes), sem prazo por último.
    stmt = stmt.order_by(Task.due_at.is_(None), Task.due_at, Task.created_at)
    return [to_out(t) for t in db.scalars(stmt)]


@router.post("", response_model=TaskOut, status_code=status.HTTP_201_CREATED)
def create_task(body: TaskCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    due_at = trim_minute(body.due_at) if body.due_at else None
    dup = svc.duplicate_task(db, user, body.title, due_at)
    if dup:
        raise conflict(DUP_MSG, dup.id)
    t = Task(**body.model_dump(exclude={"due_at"}), due_at=due_at, user_id=user.id)
    t.anchor_day = _anchor(user, t)
    db.add(t)
    db.flush()
    svc.log(db, user, "task", t.id, "created", f"Tarefa criada: {t.title}")
    db.commit()
    return to_out(t)


@router.get("/{item_id}", response_model=TaskOut)
def get_task(item_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return to_out(get_owned(db, Task, item_id, user))


@router.patch("/{item_id}", response_model=TaskOut)
def update_task(item_id: int, body: TaskUpdate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    t = get_owned(db, Task, item_id, user)
    data = body.model_dump(exclude_unset=True)
    new_status = data.pop("status", None)
    if data.get("due_at") is not None:
        data["due_at"] = trim_minute(data["due_at"])
    for k in ("title", "category", "priority", "recurrence"):
        if k in data and data[k] is None:
            data.pop(k)
    if "title" in data or "due_at" in data:
        dup = svc.duplicate_task(db, user, data.get("title", t.title), data.get("due_at", t.due_at), t.id)
        if dup:
            raise conflict(DUP_MSG, dup.id)
    for k, v in data.items():
        setattr(t, k, v)
    if t.recurrence != Recurrence.none and t.due_at is None:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Tarefas recorrentes precisam de um prazo")
    t.anchor_day = _anchor(user, t)
    if new_status is not None and new_status != t.status:
        _set_status(db, user, t, new_status)
    db.commit()
    return to_out(t)


def _set_status(db: Session, user: User, t: Task, new_status: ItemStatus) -> None:
    t.status = new_status
    if new_status == ItemStatus.done:
        t.completed_at = now_utc()
        svc.log(db, user, "task", t.id, "completed", f"Tarefa concluída: {t.title}")
        svc.spawn_next(db, user, t)
    else:
        t.completed_at = None
        svc.log(db, user, "task", t.id, "reopened", f"Tarefa reaberta: {t.title}")


@router.post("/{item_id}/complete", response_model=TaskOut)
def complete_task(item_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    t = get_owned(db, Task, item_id, user)
    if t.status != ItemStatus.done:
        _set_status(db, user, t, ItemStatus.done)
        db.commit()
    return to_out(t)


@router.delete("/{item_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_task(
    item_id: int,
    scope: str = Query("one", pattern="^(one|series)$"),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    t = get_owned(db, Task, item_id, user)
    svc.log(db, user, "task", t.id, "deleted", f"Tarefa excluída: {t.title}")
    svc.delete_item(db, user, t, scope)  # type: ignore[arg-type]
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
