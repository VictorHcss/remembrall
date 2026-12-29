from datetime import date, timedelta
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from pydantic import AwareDatetime, BaseModel
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import Payment, PaymentMethod, PaymentStatus, User
from ..schemas import PaymentCreate, PaymentOut, PaymentSummary, PaymentUpdate
from ..security import get_current_user
from ..services import items as svc
from ..services.recurrence import anchor_for
from ..services.timeutils import local_range, now_utc, today_for, user_tz
from ..services.items import brl
from .common import conflict, get_owned, like

router = APIRouter(prefix="/payments", tags=["payments"])

DUP_MSG = "Já existe um pagamento igual (mesmo destinatário, valor e vencimento)"


def _refuse_installment(p: Payment) -> None:
    """Parcelas mudam pela compra, senão a soma delas deixaria de bater com o valor total."""
    if p.purchase_id is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, "Esta é uma parcela. Edite ou exclua pela compra parcelada.")


def to_out(p: Payment, today: date) -> PaymentOut:
    out = PaymentOut.model_validate(p)
    out.overdue = svc.payment_overdue(p, today)
    return out


@router.get("", response_model=list[PaymentOut])
def list_payments(
    q: str | None = None,
    status_: str | None = Query(None, alias="status", pattern="^(pending|paid|overdue)$"),
    method: PaymentMethod | None = None,
    start: date | None = None,
    end: date | None = None,
    order: str = Query("asc", pattern="^(asc|desc)$"),
    far_installments: bool = Query(True, description="Inclui parcelas em aberto que vencem em mais de 30 dias"),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    today = today_for(user)
    svc.materialize_payments(db, user, today)
    stmt = select(Payment).where(Payment.user_id == user.id)
    if q:
        stmt = stmt.where(or_(Payment.payee.ilike(like(q)), Payment.description.ilike(like(q))))
    if method:
        stmt = stmt.where(Payment.payment_method == method)
    if status_ == "overdue":
        stmt = stmt.where(Payment.status == PaymentStatus.pending, Payment.due_date < today)
    elif status_:
        stmt = stmt.where(Payment.status == PaymentStatus(status_))
    if not far_installments:
        stmt = stmt.where(
            or_(
                Payment.purchase_id.is_(None),
                Payment.status == PaymentStatus.paid,
                Payment.due_date <= today + timedelta(days=30),
            )
        )
    if start:
        stmt = stmt.where(Payment.due_date >= start)
    if end:
        stmt = stmt.where(Payment.due_date <= end)
    col = Payment.due_date.desc() if order == "desc" else Payment.due_date
    return [to_out(p, today) for p in db.scalars(stmt.order_by(col, Payment.id))]


@router.get("/summary", response_model=PaymentSummary)
def summary(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    today = today_for(user)
    svc.materialize_payments(db, user, today)
    base = select(func.coalesce(func.sum(Payment.amount), 0)).where(Payment.user_id == user.id)
    pending = base.where(Payment.status == PaymentStatus.pending)
    month_start = today.replace(day=1)
    lo, hi = local_range(month_start, (month_start + timedelta(days=32)).replace(day=1) - timedelta(days=1), user_tz(user))
    return PaymentSummary(
        pending_total=Decimal(db.scalar(pending)),
        overdue_total=Decimal(db.scalar(pending.where(Payment.due_date < today))),
        overdue_count=db.scalar(
            select(func.count(Payment.id)).where(
                Payment.user_id == user.id, Payment.status == PaymentStatus.pending, Payment.due_date < today
            )
        ),
        paid_this_month_total=Decimal(
            db.scalar(base.where(Payment.status == PaymentStatus.paid, Payment.paid_at >= lo, Payment.paid_at < hi))
        ),
        due_next_30_days_total=Decimal(
            db.scalar(pending.where(Payment.due_date >= today, Payment.due_date <= today + timedelta(days=30)))
        ),
    )


@router.post("", response_model=PaymentOut, status_code=status.HTTP_201_CREATED)
def create_payment(body: PaymentCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    dup = svc.duplicate_payment(db, user, body.payee, body.amount, body.due_date)
    if dup:
        raise conflict(DUP_MSG, dup.id)
    p = Payment(**body.model_dump(), user_id=user.id, status=PaymentStatus.pending)
    p.anchor_day = anchor_for(p.recurrence, p.due_date)
    db.add(p)
    db.flush()
    svc.log(db, user, "payment", p.id, "created", f"Pagamento criado: {p.payee} — {brl(p.amount)}")
    db.commit()
    return to_out(p, today_for(user))


@router.get("/{item_id}", response_model=PaymentOut)
def get_payment(item_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return to_out(get_owned(db, Payment, item_id, user), today_for(user))


@router.patch("/{item_id}", response_model=PaymentOut)
def update_payment(
    item_id: int, body: PaymentUpdate, user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    p = get_owned(db, Payment, item_id, user)
    _refuse_installment(p)
    data = body.model_dump(exclude_unset=True)
    for k in ("payee", "amount", "due_date", "recurrence"):
        if k in data and data[k] is None:
            data.pop(k)
    if {"payee", "amount", "due_date"} & data.keys():
        dup = svc.duplicate_payment(
            db, user, data.get("payee", p.payee), data.get("amount", p.amount), data.get("due_date", p.due_date), p.id
        )
        if dup:
            raise conflict(DUP_MSG, dup.id)
    for k, v in data.items():
        setattr(p, k, v)
    p.anchor_day = anchor_for(p.recurrence, p.due_date)
    db.commit()
    return to_out(p, today_for(user))


class PayIn(BaseModel):
    paid_at: AwareDatetime | None = None
    payment_method: PaymentMethod | None = None


@router.post("/{item_id}/pay", response_model=PaymentOut)
def pay(item_id: int, body: PayIn | None = None, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Marca como pago. Só acontece por ação explícita do usuário."""
    p = get_owned(db, Payment, item_id, user)
    if p.status != PaymentStatus.paid:
        p.status = PaymentStatus.paid
        p.paid_at = (body.paid_at if body and body.paid_at else now_utc())
        if body and body.payment_method:
            p.payment_method = body.payment_method
        svc.log(db, user, "payment", p.id, "paid", f"Pagamento realizado: {p.payee} — {brl(p.amount)}")
        if svc.is_latest_in_series(db, p):
            svc.spawn_next(db, user, p)
        db.commit()
    return to_out(p, today_for(user))


@router.post("/{item_id}/unpay", response_model=PaymentOut)
def unpay(item_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    p = get_owned(db, Payment, item_id, user)
    if p.status == PaymentStatus.paid:
        p.status = PaymentStatus.pending
        p.paid_at = None
        svc.log(db, user, "payment", p.id, "reopened", f"Pagamento reaberto: {p.payee} — {brl(p.amount)}")
        db.commit()
    return to_out(p, today_for(user))


@router.delete("/{item_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_payment(
    item_id: int,
    scope: str = Query("one", pattern="^(one|series)$"),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    p = get_owned(db, Payment, item_id, user)
    _refuse_installment(p)
    svc.log(db, user, "payment", p.id, "deleted", f"Pagamento excluído: {p.payee} — {brl(p.amount)}")
    svc.delete_item(db, user, p, scope)  # type: ignore[arg-type]
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
