from datetime import date
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from ..database import get_db
from ..models import PaymentStatus, Purchase, User
from ..schemas import InstallmentOut, PurchaseCreate, PurchaseOut, PurchaseSummary, PurchaseUpdate
from ..security import get_current_user
from ..services import items as svc
from ..services import purchases as rules
from ..services.items import brl
from ..services.timeutils import today_for
from .common import conflict, get_owned

router = APIRouter(prefix="/purchases", tags=["purchases"])

ZERO = Decimal("0")


def to_out(p: Purchase, today: date) -> PurchaseOut:
    paid = [i for i in p.installments if i.status == PaymentStatus.paid]
    paid_total = sum((i.amount for i in paid), ZERO)
    installments = [
        InstallmentOut(
            id=i.id, number=i.installment_number, amount=i.amount, due_date=i.due_date, paid_at=i.paid_at,
            status="overdue" if svc.payment_overdue(i, today) else i.status.value,
        )
        for i in sorted(p.installments, key=lambda i: i.installment_number)
    ]
    return PurchaseOut(
        id=p.id, title=p.title, total=p.total, purchase_date=p.purchase_date, first_due_date=p.first_due_date,
        installments_count=p.installments_count, responsible=p.responsible, payment_method=p.payment_method,
        description=p.description, paid_count=len(paid), paid_total=paid_total,
        overdue_count=sum(i.status == "overdue" for i in installments),
        remaining_total=p.total - paid_total, installments=installments, created_at=p.created_at,
    )


def _load_all(db: Session, user: User) -> list[Purchase]:
    return list(
        db.scalars(select(Purchase).where(Purchase.user_id == user.id).options(selectinload(Purchase.installments)))
    )


def _rebuild(purchase: Purchase) -> None:
    if purchase.first_due_date < purchase.purchase_date:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "O primeiro vencimento não pode ser antes da compra")
    try:
        rules.rebuild(purchase)
    except rules.ScheduleError as exc:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, str(exc)) from exc


def _check_duplicate(db: Session, user: User, title: str, total: Decimal, when: date, exclude: int | None = None):
    rows = db.scalars(
        select(Purchase).where(Purchase.user_id == user.id, Purchase.total == total, Purchase.purchase_date == when)
    )
    dup = next((p for p in rows if p.id != exclude and svc.normalize(p.title) == svc.normalize(title)), None)
    if dup:
        raise conflict("Já existe uma compra igual (mesma descrição, valor e data)", dup.id)


@router.get("", response_model=list[PurchaseOut])
def list_purchases(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Todas as compras: primeiro as que têm parcela vencendo antes; as quitadas ficam no fim."""
    today = today_for(user)

    def order(p: Purchase):
        nxt = rules.next_open(p)
        return (nxt is None, nxt.due_date if nxt else date.max, -p.id)

    return [to_out(p, today) for p in sorted(_load_all(db, user), key=order)]


@router.get("/summary", response_model=PurchaseSummary)
def summary(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    today = today_for(user)
    purchases = _load_all(db, user)
    everything = [i for p in purchases for i in p.installments]
    pending = [i for i in everything if i.status == PaymentStatus.pending]
    paid = [i for i in everything if i.status == PaymentStatus.paid]
    overdue = [i for i in pending if i.due_date < today]
    next_due = min((i.due_date for i in pending if i.due_date >= today), default=None)
    return PurchaseSummary(
        purchases_count=len(purchases),
        active_count=len({i.purchase_id for i in pending}),
        purchases_total=sum((p.total for p in purchases), ZERO),
        committed_total=sum((i.amount for i in pending), ZERO),
        pending_count=len(pending),
        overdue_count=len(overdue),
        overdue_total=sum((i.amount for i in overdue), ZERO),
        paid_count=len(paid),
        paid_total=sum((i.amount for i in paid), ZERO),
        next_due_date=next_due,
        next_due_total=sum((i.amount for i in pending if i.due_date == next_due), ZERO),
    )


@router.post("", response_model=PurchaseOut, status_code=status.HTTP_201_CREATED)
def create_purchase(body: PurchaseCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    _check_duplicate(db, user, body.title, body.total, body.purchase_date)
    p = Purchase(**body.model_dump(exclude={"paid_installments"}), user_id=user.id)
    _rebuild(p)
    rules.mark_first_as_paid(p, body.paid_installments, user)
    db.add(p)
    svc.log(
        db, user, "payment", None, "created",
        f"Compra parcelada criada: {p.title} — {brl(p.total)} em {p.installments_count}x",
    )
    db.commit()
    return to_out(p, today_for(user))


@router.get("/{item_id}", response_model=PurchaseOut)
def get_purchase(item_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return to_out(get_owned(db, Purchase, item_id, user), today_for(user))


@router.patch("/{item_id}", response_model=PurchaseOut)
def update_purchase(
    item_id: int, body: PurchaseUpdate, user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    p = get_owned(db, Purchase, item_id, user)
    data = {k: v for k, v in body.model_dump(exclude_unset=True).items() if v is not None or k == "description"}
    if {"title", "total", "purchase_date"} & data.keys():
        _check_duplicate(
            db, user, data.get("title", p.title), data.get("total", p.total),
            data.get("purchase_date", p.purchase_date), p.id,
        )
    for k, v in data.items():
        setattr(p, k, v)
    _rebuild(p)  # em caso de erro nada é salvo: a sessão fecha sem commit
    db.commit()
    return to_out(p, today_for(user))


@router.delete("/{item_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_purchase(item_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Exclui a compra e todas as parcelas, inclusive as pagas."""
    p = get_owned(db, Purchase, item_id, user)
    svc.log(db, user, "payment", None, "deleted", f"Compra parcelada excluída: {p.title} — {brl(p.total)}")
    db.delete(p)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
