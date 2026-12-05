from datetime import date, datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..config import get_settings
from ..database import get_db
from ..models import ActivityLog, NotificationDismissal, User
from ..schemas import (
    ActivityOut,
    AgendaItem,
    DashboardOut,
    DismissIn,
    NotificationOut,
    SettingsOut,
    SettingsUpdate,
)
from ..security import get_current_user
from ..services import overview

router = APIRouter(tags=["overview"])


@router.get("/dashboard", response_model=DashboardOut)
def get_dashboard(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return overview.dashboard(db, user)


@router.get("/calendar", response_model=list[AgendaItem])
def get_calendar(
    start: date, end: date, user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    if end < start:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Intervalo inválido")
    if end - start > timedelta(days=100):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Intervalo máximo de 100 dias")
    return overview.calendar(db, user, start, end)


@router.get("/search", response_model=list[AgendaItem])
def search(
    q: str = Query(..., min_length=1, max_length=100),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return overview.search(db, user, q.strip())


@router.get("/notifications", response_model=list[NotificationOut])
def get_notifications(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return overview.notifications(db, user)


@router.post("/notifications/dismiss", status_code=status.HTTP_204_NO_CONTENT)
def dismiss(body: DismissIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    db.add(NotificationDismissal(user_id=user.id, key=body.key))
    try:
        db.commit()
    except IntegrityError:
        db.rollback()  # já dispensada
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/history", response_model=list[ActivityOut])
def history(
    entity_type: str | None = Query(None, pattern="^(reminder|task|payment|appointment)$"),
    action: str | None = Query(None, pattern="^(created|completed|paid|reopened|deleted)$"),
    before: datetime | None = None,
    limit: int = Query(50, ge=1, le=200),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    stmt = select(ActivityLog).where(ActivityLog.user_id == user.id)
    if entity_type:
        stmt = stmt.where(ActivityLog.entity_type == entity_type)
    if action:
        stmt = stmt.where(ActivityLog.action == action)
    if before:
        stmt = stmt.where(ActivityLog.created_at < before)
    return db.scalars(stmt.order_by(ActivityLog.created_at.desc(), ActivityLog.id.desc()).limit(limit)).all()


def _settings_out(user: User) -> SettingsOut:
    out = SettingsOut.model_validate(user.settings)
    out.ai_provider = "gemini" if get_settings().gemini_api_key else "local"
    return out


@router.get("/settings", response_model=SettingsOut)
def read_settings(user: User = Depends(get_current_user)):
    return _settings_out(user)


@router.patch("/settings", response_model=SettingsOut)
def update_settings(body: SettingsUpdate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    for k, v in body.model_dump(exclude_unset=True).items():
        if v is not None:
            setattr(user.settings, k, v)
    db.commit()
    return _settings_out(user)
