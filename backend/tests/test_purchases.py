from datetime import date, datetime, timedelta
from decimal import Decimal
from zoneinfo import ZoneInfo

import pytest
from conftest import register

from app.services.purchases import ScheduleError, split_amount


def today_sp() -> date:
    return datetime.now(ZoneInfo("America/Sao_Paulo")).date()


def body(**over) -> dict:
    t = today_sp()
    return {
        "title": "Notebook",
        "total": "1000.00",
        "purchase_date": t.isoformat(),
        "first_due_date": (t + timedelta(days=10)).isoformat(),
        "installments_count": 3,
        "responsible": "Neville",
        "payment_method": "credit_card",
        **over,
    }


def create(client, auth, **over) -> dict:
    r = client.post("/api/purchases", json=body(**over), headers=auth)
    assert r.status_code == 201, r.text
    return r.json()


def amounts(p: dict) -> list[str]:
    return [i["amount"] for i in p["installments"]]


@pytest.mark.parametrize("total, parts", [("100.00", 3), ("1000.00", 7), ("0.05", 5), ("99999999.99", 120), ("10", 1)])
def test_split_always_sums_to_the_total(total, parts):
    values = split_amount(Decimal(total), parts)
    assert len(values) == parts and sum(values) == Decimal(total)
    assert len(set(values[1:])) <= 1 and values[0] >= values[-1]  # só a primeira pode ser diferente


def test_split_rejects_less_than_one_cent_each():
    with pytest.raises(ScheduleError):
        split_amount(Decimal("0.02"), 3)


def test_create_generates_installments(client, auth):
    p = create(client, auth)
    assert amounts(p) == ["333.34", "333.33", "333.33"]
    assert [i["number"] for i in p["installments"]] == [1, 2, 3]
    assert {i["status"] for i in p["installments"]} == {"pending"}
    assert p["remaining_total"] == "1000.00" and p["paid_count"] == 0


def test_due_dates_keep_the_original_day(client, auth):
    p = create(client, auth, purchase_date="2027-01-05", first_due_date="2027-01-31", installments_count=4)
    assert [i["due_date"] for i in p["installments"]] == ["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30"]


def test_status_paid_pending_and_overdue(client, auth):
    t = today_sp()
    p = create(
        client, auth, purchase_date=(t - timedelta(days=80)).isoformat(),
        first_due_date=(t - timedelta(days=45)).isoformat(), installments_count=6, paid_installments=1,
    )
    st = [i["status"] for i in p["installments"]]
    assert st[0] == "paid" and st[1] == "overdue" and st[-1] == "pending"

    second = p["installments"][1]["id"]
    assert client.post(f"/api/payments/{second}/pay", headers=auth).status_code == 200
    p = client.get(f"/api/purchases/{p['id']}", headers=auth).json()
    assert p["paid_count"] == 2 and p["installments"][1]["status"] == "paid"
    assert Decimal(p["paid_total"]) + Decimal(p["remaining_total"]) == Decimal(p["total"])

    client.post(f"/api/payments/{second}/unpay", headers=auth)
    p = client.get(f"/api/purchases/{p['id']}", headers=auth).json()
    assert p["installments"][1]["status"] == "overdue"
    assert len(p["installments"]) == 6


def test_edit_keeps_paid_installments_and_redistributes_the_rest(client, auth):
    p = create(client, auth)
    first = p["installments"][0]
    client.post(f"/api/payments/{first['id']}/pay", headers=auth)
    r = client.patch(
        f"/api/purchases/{p['id']}",
        json={"title": "Notebook novo", "total": "1200.00", "installments_count": 5}, headers=auth,
    )
    assert r.status_code == 200, r.text
    p = r.json()
    assert p["installments"][0]["amount"] == "333.34" and p["installments"][0]["status"] == "paid"
    assert len(p["installments"]) == 5
    assert sum(Decimal(a) for a in amounts(p)) == Decimal("1200.00")
    payees = {x["payee"] for x in client.get("/api/payments", headers=auth).json()}
    assert "Notebook novo (5/5)" in payees and len(payees) == 5

    # editar só o nome não muda valores nem recria parcelas
    before = p["installments"]
    after = client.patch(f"/api/purchases/{p['id']}", json={"title": "Note"}, headers=auth).json()["installments"]
    assert after == before


def test_edit_can_reduce_installments(client, auth):
    p = create(client, auth, installments_count=5)
    p = client.patch(f"/api/purchases/{p['id']}", json={"installments_count": 2}, headers=auth).json()
    assert amounts(p) == ["500.00", "500.00"]
    assert len(client.get("/api/payments", headers=auth).json()) == 2


def test_edit_that_conflicts_with_paid_installments_changes_nothing(client, auth):
    p = create(client, auth)
    client.post(f"/api/payments/{p['installments'][2]['id']}/pay", headers=auth)
    before = client.get(f"/api/purchases/{p['id']}", headers=auth).json()
    for change in ({"installments_count": 2}, {"total": "333.00"}):
        assert client.patch(f"/api/purchases/{p['id']}", json=change, headers=auth).status_code == 422
    assert client.get(f"/api/purchases/{p['id']}", headers=auth).json() == before


def test_fully_paid_purchase_can_be_renamed_but_not_repriced(client, auth):
    p = create(client, auth, paid_installments=3)
    url = f"/api/purchases/{p['id']}"
    assert client.patch(url, json={"title": "Outro"}, headers=auth).status_code == 200
    assert client.patch(url, json={"total": "2000"}, headers=auth).status_code == 422


@pytest.mark.parametrize(
    "over",
    [
        {"installments_count": 0},
        {"installments_count": 121},
        {"total": "0"},
        {"total": "0.02"},
        {"paid_installments": 4},
        {"responsible": "  "},
        {"first_due_date": "2020-01-01"},
    ],
)
def test_invalid_purchases_are_refused(client, auth, over):
    assert client.post("/api/purchases", json=body(**over), headers=auth).status_code == 422
    assert client.get("/api/payments", headers=auth).json() == []


def test_duplicate_purchase_is_refused(client, auth):
    create(client, auth)
    assert client.post("/api/purchases", json=body(title=" notebook "), headers=auth).status_code == 409


def test_installment_cannot_be_edited_or_deleted_alone(client, auth):
    iid = create(client, auth)["installments"][0]["id"]
    assert client.patch(f"/api/payments/{iid}", json={"amount": "1"}, headers=auth).status_code == 409
    assert client.delete(f"/api/payments/{iid}", headers=auth).status_code == 409


def test_delete_removes_installments(client, auth):
    p = create(client, auth)
    assert client.delete(f"/api/purchases/{p['id']}", headers=auth).status_code == 204
    assert client.get("/api/purchases", headers=auth).json() == []
    assert client.get("/api/payments", headers=auth).json() == []


def test_summary(client, auth):
    t = today_sp()
    create(client, auth, paid_installments=1)
    create(client, auth, title="Curso", total="300", installments_count=1, paid_installments=1)
    create(
        client, auth, title="Sofá", total="200", installments_count=2,
        purchase_date=(t - timedelta(days=9)).isoformat(), first_due_date=(t - timedelta(days=5)).isoformat(),
    )
    s = client.get("/api/purchases/summary", headers=auth).json()
    assert (s["purchases_count"], s["active_count"]) == (3, 2)
    assert (s["pending_count"], s["overdue_count"], s["paid_count"]) == (4, 1, 2)
    assert Decimal(s["committed_total"]) == Decimal("866.66")
    assert Decimal(s["paid_total"]) == Decimal("633.34")
    assert Decimal(s["purchases_total"]) == Decimal("1500")
    assert s["next_due_date"] >= t.isoformat()


def test_users_only_see_their_own_purchases(client, auth):
    p = create(client, auth)
    other = register(client, "luna@hogwarts.edu")
    assert client.get("/api/purchases", headers=other).json() == []
    url = f"/api/purchases/{p['id']}"
    assert client.get(url, headers=other).status_code == 404
    assert client.patch(url, json={"title": "x"}, headers=other).status_code == 404
    assert client.delete(url, headers=other).status_code == 404


def test_installments_reach_bell_push_calendar_and_search(client, auth):
    from app.schemas import NotificationOut
    from app.services.push import payload_for

    due = today_sp() + timedelta(days=1)
    p = create(client, auth, first_due_date=due.isoformat(), responsible="Vó Augusta")
    [n] = client.get("/api/notifications", headers=auth).json()
    assert n["title"] == "Pagamento: Notebook (1/3)" and n["message"].endswith("Vó Augusta")
    assert payload_for(NotificationOut(**n))["url"] == f"/parceladas?focus={p['id']}"

    cal = client.get(f"/api/calendar?start={due}&end={due}", headers=auth).json()
    assert [(i["title"], i["purchase_id"]) for i in cal] == [("Notebook (1/3)", p["id"])]

    found = client.get("/api/search?q=note", headers=auth).json()
    assert [i["title"] for i in found] == ["Notebook (1/3)"]  # uma linha por compra


def test_payments_page_can_hide_far_installments(client, auth):
    create(client, auth, installments_count=12)
    assert len(client.get("/api/payments", headers=auth).json()) == 12
    assert len(client.get("/api/payments?far_installments=false", headers=auth).json()) == 1
