"""Compras parceladas: divisão do valor, vencimentos e recálculo das parcelas em aberto."""

from datetime import date, datetime, time, timezone
from decimal import Decimal

from ..models import Payment, PaymentStatus, Purchase, User
from .recurrence import add_months
from .timeutils import now_utc, user_tz

CENT = Decimal("0.01")


class ScheduleError(ValueError):
    """Os novos valores não combinam com as parcelas que já foram pagas."""


def split_amount(total: Decimal, parts: int) -> list[Decimal]:
    """Divide em parcelas iguais; os centavos que sobram vão para a primeira.

    A soma é sempre exata: 100,00 em 3x = 33,34 + 33,33 + 33,33.
    """
    cents = int(total / CENT)
    base, rest = divmod(cents, parts)
    if base == 0:
        raise ScheduleError("O valor é pequeno demais para essa quantidade de parcelas")
    return [(base + (rest if i == 0 else 0)) * CENT for i in range(parts)]


def due_date_for(first_due: date, number: int) -> date:
    # Sempre a partir da primeira: dia 31 vira 28/29 em fevereiro e volta para 31 em março.
    return add_months(first_due, number - 1)


def rebuild(purchase: Purchase) -> None:
    """Deixa as parcelas de acordo com a compra, sem mexer nas que já foram pagas.

    O que falta pagar (total menos o já pago) é dividido entre as parcelas em aberto.
    """
    count = purchase.installments_count
    paid = {p.installment_number: p for p in purchase.installments if p.status == PaymentStatus.paid}
    if paid and max(paid) > count:
        raise ScheduleError(f"A parcela {max(paid)} já foi paga; a compra não pode ter menos parcelas que isso")

    open_numbers = [n for n in range(1, count + 1) if n not in paid]
    remaining = purchase.total - sum((p.amount for p in paid.values()), Decimal("0"))
    if open_numbers:
        if remaining <= 0:
            raise ScheduleError("As parcelas já pagas somam o novo valor total ou mais")
        amounts = dict(zip(open_numbers, split_amount(remaining, len(open_numbers))))
    elif remaining != 0:
        raise ScheduleError("Todas as parcelas já foram pagas; o valor total não pode mudar")
    else:
        amounts = {}

    pending = {p.installment_number: p for p in purchase.installments if p.status != PaymentStatus.paid}
    for number, payment in pending.items():
        if number not in amounts:
            purchase.installments.remove(payment)
    for number, amount in amounts.items():
        payment = pending.get(number)
        if payment is None:
            payment = Payment(user_id=purchase.user_id, installment_number=number, status=PaymentStatus.pending)
            purchase.installments.append(payment)
        payment.amount = amount
        payment.due_date = due_date_for(purchase.first_due_date, number)
        payment.payment_method = purchase.payment_method
    for payment in purchase.installments:
        payment.payee = f"{purchase.title} ({payment.installment_number}/{count})"


def mark_first_as_paid(purchase: Purchase, count: int, user: User) -> None:
    """Parcelas que o usuário informou já ter pago, registradas na data em que venceram."""
    now = now_utc()
    for payment in purchase.installments:
        if payment.installment_number <= count:
            due_noon = datetime.combine(payment.due_date, time(12), user_tz(user)).astimezone(timezone.utc)
            payment.status = PaymentStatus.paid
            payment.paid_at = min(due_noon, now)


def next_open(purchase: Purchase) -> Payment | None:
    pending = [p for p in purchase.installments if p.status == PaymentStatus.pending]
    return min(pending, key=lambda p: p.due_date, default=None)
