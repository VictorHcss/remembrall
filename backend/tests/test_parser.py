from datetime import date, time
from decimal import Decimal

from app.services.assistant.local_parser import parse, parse_amount, split_clauses

TODAY = date(2026, 12, 4)  # sexta-feira


def test_spec_example_payment_to_mother():
    [f] = parse("Preciso pagar R$ 250 para minha mãe no dia 10.", TODAY)
    assert f.type == "payment"
    assert f.amount == Decimal("250.00")
    assert f.payee == "Mãe"
    assert f.date == date(2026, 12, 10)
    assert f.ambiguities == []


def test_spec_example_two_items_in_one_message():
    items = parse("Tenho que comprar ração amanhã e pagar a internet dia 15", TODAY)
    assert [i.type for i in items] == ["task", "payment"]
    task, payment = items
    assert task.title == "Comprar ração"
    assert task.category == "shopping"
    assert task.date == date(2026, 12, 5)
    assert payment.payee == "Internet"
    assert payment.date == date(2026, 12, 15)
    assert payment.amount is None  # valor não informado: o usuário precisa completar


def test_past_day_rolls_to_next_month_with_ambiguity():
    [f] = parse("Estudar para a prova dia 2", TODAY)
    assert f.date == date(2027, 1, 2)
    assert f.ambiguities, "deve avisar que supôs o próximo mês"


def test_amount_formats():
    assert parse_amount("1.500,00") == Decimal("1500.00")
    assert parse_amount("1.500") == Decimal("1500.00")
    assert parse_amount("12,5") == Decimal("12.50")
    assert parse_amount("99.90") == Decimal("99.90")


def test_monthly_recurrence_and_method():
    [f] = parse("Pagar aluguel de R$ 1.500,00 todo dia 5 no pix", TODAY)
    assert f.recurrence == "monthly"
    assert f.date == date(2026, 12, 5)
    assert f.payment_method == "pix"
    assert f.payee == "Aluguel"


def test_appointment_with_time():
    [f] = parse("Reunião com cliente segunda às 9h30", TODAY)
    assert f.type == "appointment"
    assert f.kind == "meeting"
    assert f.date == date(2026, 12, 7)
    assert f.time == time(9, 30)


def test_scheduling_is_a_task_not_an_appointment():
    [f] = parse("Marcar consulta com o dermatologista", TODAY)
    assert f.type == "task"


def test_reminder_and_priority():
    [f] = parse("Me lembre de ligar para o João amanhã às 3 da tarde, é urgente", TODAY)
    assert f.type == "reminder"
    assert f.title == "Ligar para o João"
    assert f.time == time(15, 0)
    assert f.priority == "high"


def test_split_keeps_amount_with_dot():
    assert split_clauses("Pagar R$ 1.200 de aluguel. Comprar pão") == ["Pagar R$ 1.200 de aluguel", "Comprar pão"]


def test_explicit_date():
    [f] = parse("Viagem para Salvador 20/12 às 07:15", TODAY)
    assert f.type == "appointment" and f.kind == "trip"
    assert f.date == date(2026, 12, 20) and f.time == time(7, 15)
