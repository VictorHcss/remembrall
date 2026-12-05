from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import Appointment, AppointmentKind, User
from ..schemas import AppointmentCreate, AppointmentOut, AppointmentUpdate
from ..security import get_current_user
from ..services import items as svc
from ..services.timeutils import local_range, now_utc, trim_minute, user_tz
from .common import conflict, get_owned, like

router = APIRouter(prefix="/appointments", tags=["appointments"])

DUP_MSG = "Já existe um compromisso igual neste horário"


def to_out(a: Appointment) -> AppointmentOut:
    out = AppointmentOut.model_validate(a)
    out.past = (a.ends_at or a.starts_at) < now_utc()
    return out


@router.get("", response_model=list[AppointmentOut])
def list_appointments(
    q: str | None = None,
    kind: AppointmentKind | None = None,
    when: str | None = Query(None, pattern="^(upcoming|past)$"),
    start: date | None = None,
    end: date | None = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    stmt = select(Appointment).where(Appointment.user_id == user.id)
    if q:
        stmt = stmt.where(
            or_(
                Appointment.title.ilike(like(q)),
                Appointment.location.ilike(like(q)),
                Appointment.description.ilike(like(q)),
            )
        )
    if kind:
        stmt = stmt.where(Appointment.kind == kind)
    now = now_utc()
    if when == "upcoming":
        stmt = stmt.where(Appointment.starts_at >= now)
    elif when == "past":
        stmt = stmt.where(Appointment.starts_at < now)
    if start or end:
        lo, hi = local_range(start or date(1970, 1, 1), end or date(9998, 12, 31), user_tz(user))
        stmt = stmt.where(Appointment.starts_at >= lo, Appointment.starts_at < hi)
    order = Appointment.starts_at.desc() if when == "past" else Appointment.starts_at
    return [to_out(a) for a in db.scalars(stmt.order_by(order))]


@router.post("", response_model=AppointmentOut, status_code=status.HTTP_201_CREATED)
def create_appointment(body: AppointmentCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    starts_at = trim_minute(body.starts_at)
    dup = svc.duplicate_appointment(db, user, body.title, starts_at)
    if dup:
        raise conflict(DUP_MSG, dup.id)
    a = Appointment(
        **body.model_dump(exclude={"starts_at", "ends_at"}),
        starts_at=starts_at,
        ends_at=trim_minute(body.ends_at) if body.ends_at else None,
        user_id=user.id,
    )
    db.add(a)
    db.flush()
    svc.log(db, user, "appointment", a.id, "created", f"Compromisso criado: {a.title}")
    db.commit()
    return to_out(a)


@router.get("/{item_id}", response_model=AppointmentOut)
def get_appointment(item_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return to_out(get_owned(db, Appointment, item_id, user))


@router.patch("/{item_id}", response_model=AppointmentOut)
def update_appointment(
    item_id: int, body: AppointmentUpdate, user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    a = get_owned(db, Appointment, item_id, user)
    data = body.model_dump(exclude_unset=True)
    for k in ("title", "kind", "starts_at"):
        if k in data and data[k] is None:
            data.pop(k)
    for k in ("starts_at", "ends_at"):
        if data.get(k) is not None:
            data[k] = trim_minute(data[k])
    if "title" in data or "starts_at" in data:
        dup = svc.duplicate_appointment(db, user, data.get("title", a.title), data.get("starts_at", a.starts_at), a.id)
        if dup:
            raise conflict(DUP_MSG, dup.id)
    for k, v in data.items():
        setattr(a, k, v)
    if a.ends_at is not None and a.ends_at < a.starts_at:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "O término deve ser depois do início")
    db.commit()
    return to_out(a)


@router.delete("/{item_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_appointment(item_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    a = get_owned(db, Appointment, item_id, user)
    svc.log(db, user, "appointment", a.id, "deleted", f"Compromisso excluído: {a.title}")
    db.delete(a)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
