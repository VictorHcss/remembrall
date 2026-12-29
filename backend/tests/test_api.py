from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

from conftest import register

SP = ZoneInfo("America/Sao_Paulo")


def now_sp() -> datetime:
    return datetime.now(SP).replace(second=0, microsecond=0)


def today_sp() -> date:
    return now_sp().date()


# ---------- Autenticação e isolamento ----------


def test_register_login_me(client):
    register(client)
    r = client.post("/api/auth/login", json={"email": "NEVILLE@hogwarts.edu", "password": "mimbulus123"})
    assert r.status_code == 200
    me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {r.json()['access_token']}"})
    assert me.json()["email"] == "neville@hogwarts.edu"


def test_wrong_password_and_missing_token(client):
    register(client)
    assert client.post("/api/auth/login", json={"email": "neville@hogwarts.edu", "password": "x" * 8}).status_code == 401
    assert client.get("/api/tasks").status_code == 401
    assert client.get("/api/tasks", headers={"Authorization": "Bearer lixo"}).status_code == 401


def test_change_password(client):
    old = register(client)
    url = "/api/auth/change-password"
    r = client.post(url, headers=old, json={"current_password": "errada123", "new_password": "nova-senha-1"})
    assert r.status_code == 400
    r = client.post(url, headers=old, json={"current_password": "mimbulus123", "new_password": "mimbulus123"})
    assert r.status_code == 400
    r = client.post(url, headers=old, json={"current_password": "mimbulus123", "new_password": "curta"})
    assert r.status_code == 422
    r = client.post(url, headers=old, json={"current_password": "mimbulus123", "new_password": "nova-senha-1"})
    assert r.status_code == 200
    new = {"Authorization": f"Bearer {r.json()['access_token']}"}
    # Tokens emitidos antes da troca deixam de valer; o novo funciona.
    assert client.get("/api/auth/me", headers=old).status_code == 401
    assert client.get("/api/auth/me", headers=new).status_code == 200
    login = lambda pw: client.post("/api/auth/login", json={"email": "neville@hogwarts.edu", "password": pw})
    assert login("mimbulus123").status_code == 401
    assert login("nova-senha-1").status_code == 200


def test_login_rate_limit(client):
    register(client)
    login = lambda pw: client.post("/api/auth/login", json={"email": "neville@hogwarts.edu", "password": pw})
    for _ in range(5):
        assert login("errada-123").status_code == 401
    blocked = login("mimbulus123")  # bloqueado mesmo com a senha certa
    assert blocked.status_code == 429
    assert int(blocked.headers["Retry-After"]) > 0


def test_successful_login_resets_failures(client):
    register(client)
    login = lambda pw: client.post("/api/auth/login", json={"email": "neville@hogwarts.edu", "password": pw})
    for _ in range(4):
        login("errada-123")
    assert login("mimbulus123").status_code == 200
    for _ in range(4):
        assert login("errada-123").status_code == 401


def test_duplicate_email(client):
    register(client)
    r = client.post("/api/auth/register", json={"name": "N", "email": "neville@hogwarts.edu", "password": "12345678"})
    assert r.status_code == 409


def test_users_cannot_see_each_other(client):
    a = register(client, "a@x.com")
    b = register(client, "b@x.com")
    t = client.post("/api/tasks", json={"title": "Segredo"}, headers=a).json()
    assert client.get(f"/api/tasks/{t['id']}", headers=b).status_code == 404
    assert client.get("/api/tasks", headers=b).json() == []
    assert client.delete(f"/api/tasks/{t['id']}", headers=b).status_code == 404


# ---------- Lembretes ----------


def test_reminder_crud_and_duplicate(client, auth):
    when = (now_sp() + timedelta(days=2)).isoformat()
    body = {"title": "Regar a Mimbulus", "remind_at": when, "category": "personal", "priority": "high"}
    r = client.post("/api/reminders", json=body, headers=auth)
    assert r.status_code == 201
    rid = r.json()["id"]

    dup = client.post("/api/reminders", json={**body, "title": "  regar a  MIMBULUS "}, headers=auth)
    assert dup.status_code == 409
    assert dup.json()["detail"]["existing_id"] == rid

    r = client.patch(f"/api/reminders/{rid}", json={"title": "Regar a planta"}, headers=auth)
    assert r.json()["title"] == "Regar a planta"
    assert client.get("/api/reminders?q=planta", headers=auth).json()[0]["id"] == rid
    assert client.delete(f"/api/reminders/{rid}", headers=auth).status_code == 204
    assert client.get("/api/reminders", headers=auth).json() == []


def test_naive_datetime_rejected(client, auth):
    r = client.post("/api/reminders", json={"title": "X", "remind_at": "2026-12-10T10:00:00"}, headers=auth)
    assert r.status_code == 422


def test_timezone_roundtrip(client, auth):
    r = client.post("/api/reminders", json={"title": "Fuso", "remind_at": "2030-01-10T09:00:00-03:00"}, headers=auth)
    out = datetime.fromisoformat(r.json()["remind_at"])
    assert out == datetime(2030, 1, 10, 12, 0, tzinfo=ZoneInfo("UTC"))


def test_recurring_reminder_spawns_next_on_complete(client, auth):
    when = now_sp() + timedelta(hours=1)
    r = client.post(
        "/api/reminders", json={"title": "Remédio", "remind_at": when.isoformat(), "recurrence": "daily"}, headers=auth
    ).json()
    client.post(f"/api/reminders/{r['id']}/complete", headers=auth)
    # completar de novo não duplica a próxima ocorrência
    client.patch(f"/api/reminders/{r['id']}", json={"status": "pending"}, headers=auth)
    client.post(f"/api/reminders/{r['id']}/complete", headers=auth)
    pending = client.get("/api/reminders?status=pending", headers=auth).json()
    assert len(pending) == 1
    nxt = datetime.fromisoformat(pending[0]["remind_at"]).astimezone(SP)
    assert nxt == when + timedelta(days=1)
    assert pending[0]["series_id"] == r["series_id"]


# ---------- Tarefas ----------


def test_task_overdue_and_complete(client, auth):
    past = (now_sp() - timedelta(hours=3)).isoformat()
    t = client.post("/api/tasks", json={"title": "Entregar documento", "due_at": past}, headers=auth).json()
    assert t["overdue"] is True
    assert [x["id"] for x in client.get("/api/tasks?status=overdue", headers=auth).json()] == [t["id"]]
    done = client.post(f"/api/tasks/{t['id']}/complete", headers=auth).json()
    assert done["status"] == "done" and done["overdue"] is False and done["completed_at"]


def test_recurring_task_requires_due_date(client, auth):
    r = client.post("/api/tasks", json={"title": "Academia", "recurrence": "weekly"}, headers=auth)
    assert r.status_code == 422


# ---------- Pagamentos ----------


def test_payment_overdue_never_auto_paid_and_series_continues(client, auth):
    due = today_sp() - timedelta(days=40)
    p = client.post(
        "/api/payments",
        json={"payee": "Internet", "amount": "99.90", "due_date": due.isoformat(), "recurrence": "monthly"},
        headers=auth,
    ).json()
    assert p["status"] == "pending" and p["overdue"] is True

    items = client.get("/api/payments", headers=auth).json()
    # as ocorrências até hoje foram criadas, todas pendentes; nenhuma marcada como paga
    assert all(i["status"] == "pending" for i in items)
    assert len(items) >= 2
    assert date.fromisoformat(items[-1]["due_date"]) >= today_sp()
    assert len({i["due_date"] for i in items}) == len(items)
    # listar de novo não duplica nada
    assert len(client.get("/api/payments", headers=auth).json()) == len(items)


def test_concurrent_materialization_does_not_fail(client, auth, monkeypatch):
    """Painel e sino abrem juntos e tentam criar a mesma ocorrência; o segundo não pode virar 409."""
    from sqlalchemy.exc import IntegrityError

    from app.services import items

    due = today_sp() - timedelta(days=40)
    client.post(
        "/api/payments",
        json={"payee": "Internet", "amount": "99.90", "due_date": due.isoformat(), "recurrence": "monthly"},
        headers=auth,
    )
    real = items.spawn_next

    def other_request_won(*args, **kwargs):
        raise IntegrityError("INSERT", {}, Exception("uq_payment_occurrence"))

    monkeypatch.setattr(items, "spawn_next", other_request_won)
    assert client.get("/api/notifications", headers=auth).status_code == 200
    assert client.get("/api/dashboard", headers=auth).status_code == 200

    monkeypatch.setattr(items, "spawn_next", real)
    payments = client.get("/api/payments", headers=auth).json()
    assert date.fromisoformat(payments[-1]["due_date"]) >= today_sp()


def test_pay_spawns_next_occurrence_with_anchor_day(client, auth):
    due = date(today_sp().year + 1, 1, 31)
    p = client.post(
        "/api/payments",
        json={"payee": "Aluguel", "amount": "1500", "due_date": due.isoformat(), "recurrence": "monthly"},
        headers=auth,
    ).json()
    paid = client.post(f"/api/payments/{p['id']}/pay", json={"payment_method": "pix"}, headers=auth).json()
    assert paid["status"] == "paid" and paid["payment_method"] == "pix"
    pending = client.get("/api/payments?status=pending", headers=auth).json()
    assert [x["due_date"] for x in pending] == [date(due.year, 2, 28).isoformat()]
    nxt = pending[0]
    client.post(f"/api/payments/{nxt['id']}/pay", headers=auth)
    pending = client.get("/api/payments?status=pending", headers=auth).json()
    assert pending[0]["due_date"] == date(due.year, 3, 31).isoformat()

    history = client.get("/api/payments?status=paid&order=desc", headers=auth).json()
    assert len(history) == 2


def test_duplicate_payment_and_validation(client, auth):
    body = {"payee": "Mãe", "amount": "250.00", "due_date": "2030-01-10"}
    assert client.post("/api/payments", json=body, headers=auth).status_code == 201
    assert client.post("/api/payments", json={**body, "payee": "mae"}, headers=auth).status_code == 409
    assert client.post("/api/payments", json={**body, "amount": "-5"}, headers=auth).status_code == 422


def test_delete_series_stops_recurrence(client, auth):
    due = today_sp() + timedelta(days=5)
    p = client.post(
        "/api/payments",
        json={"payee": "Streaming", "amount": "39.90", "due_date": due.isoformat(), "recurrence": "monthly"},
        headers=auth,
    ).json()
    client.post(f"/api/payments/{p['id']}/pay", headers=auth)
    nxt = client.get("/api/payments?status=pending", headers=auth).json()[0]
    assert client.delete(f"/api/payments/{nxt['id']}?scope=series", headers=auth).status_code == 204
    remaining = client.get("/api/payments", headers=auth).json()
    assert len(remaining) == 1 and remaining[0]["status"] == "paid" and remaining[0]["recurrence"] == "none"


def test_payment_summary(client, auth):
    client.post("/api/payments", json={"payee": "Luz", "amount": "100", "due_date": (today_sp() - timedelta(days=1)).isoformat()}, headers=auth)
    client.post("/api/payments", json={"payee": "Água", "amount": "50.5", "due_date": (today_sp() + timedelta(days=3)).isoformat()}, headers=auth)
    s = client.get("/api/payments/summary", headers=auth).json()
    assert s["overdue_count"] == 1
    assert float(s["overdue_total"]) == 100
    assert float(s["pending_total"]) == 150.5
    assert float(s["due_next_30_days_total"]) == 50.5


# ---------- Compromissos ----------


def test_appointment_validation(client, auth):
    start = now_sp() + timedelta(days=1)
    bad = {"title": "Consulta", "starts_at": start.isoformat(), "ends_at": (start - timedelta(hours=1)).isoformat()}
    assert client.post("/api/appointments", json=bad, headers=auth).status_code == 422
    ok = {"title": "Consulta", "kind": "medical", "starts_at": start.isoformat(), "location": "Clínica"}
    assert client.post("/api/appointments", json=ok, headers=auth).status_code == 201
    assert client.get("/api/appointments?when=upcoming", headers=auth).json()[0]["location"] == "Clínica"


# ---------- Esfera, notificações, histórico ----------


def test_sphere_states_follow_real_data(client, auth):
    assert client.get("/api/dashboard", headers=auth).json()["sphere"]["state"] == "normal"

    soon = (now_sp() + timedelta(hours=5)).isoformat()
    t = client.post("/api/tasks", json={"title": "Ligar para a avó", "due_at": soon}, headers=auth).json()
    d = client.get("/api/dashboard", headers=auth).json()
    assert d["sphere"]["state"] == "attention"
    assert d["dont_forget"][0]["id"] == t["id"]

    client.post("/api/payments", json={"payee": "Cartão", "amount": "300", "due_date": (today_sp() - timedelta(days=2)).isoformat()}, headers=auth)
    d = client.get("/api/dashboard", headers=auth).json()
    assert d["sphere"]["state"] == "critical"
    assert any("atrasado" in r for r in d["sphere"]["reasons"])
    assert d["counts"]["overdue"] == 1
    assert d["dont_forget"][0]["type"] == "payment"


def test_notifications_and_dismiss(client, auth):
    client.patch("/api/settings", json={"payment_lead_days": 5}, headers=auth)
    client.post("/api/payments", json={"payee": "Escola", "amount": "800", "due_date": (today_sp() + timedelta(days=4)).isoformat()}, headers=auth)
    client.post("/api/payments", json={"payee": "Academia", "amount": "90", "due_date": (today_sp() + timedelta(days=20)).isoformat()}, headers=auth)
    notes = client.get("/api/notifications", headers=auth).json()
    assert [n["title"] for n in notes] == ["Pagamento: Escola"]
    assert "Vence em 4 dias" in notes[0]["message"]
    assert client.post("/api/notifications/dismiss", json={"key": notes[0]["key"]}, headers=auth).status_code == 204
    assert client.post("/api/notifications/dismiss", json={"key": notes[0]["key"]}, headers=auth).status_code == 204
    assert client.get("/api/notifications", headers=auth).json() == []


def test_history_records_actions(client, auth):
    t = client.post("/api/tasks", json={"title": "Comprar ração"}, headers=auth).json()
    client.post(f"/api/tasks/{t['id']}/complete", headers=auth)
    h = client.get("/api/history", headers=auth).json()
    assert [x["action"] for x in h] == ["completed", "created"]
    assert client.get("/api/history?action=completed", headers=auth).json()[0]["summary"] == "Tarefa concluída: Comprar ração"


def test_calendar_and_search(client, auth):
    day = today_sp() + timedelta(days=3)
    client.post("/api/payments", json={"payee": "Internet", "amount": "100", "due_date": day.isoformat()}, headers=auth)
    client.post("/api/tasks", json={"title": "Internet: trocar roteador", "due_at": datetime.combine(day, datetime.min.time(), SP).replace(hour=10).isoformat()}, headers=auth)
    cal = client.get(f"/api/calendar?start={day.isoformat()}&end={day.isoformat()}", headers=auth).json()
    assert {c["type"] for c in cal} == {"payment", "task"}
    assert len(client.get("/api/search?q=internet", headers=auth).json()) == 2


def test_settings_validation(client, auth):
    assert client.patch("/api/settings", json={"timezone": "Hogwarts/Castelo"}, headers=auth).status_code == 422
    r = client.patch("/api/settings", json={"timezone": "Europe/London", "task_lead_hours": 6}, headers=auth)
    assert r.json()["timezone"] == "Europe/London" and r.json()["task_lead_hours"] == 6


# ---------- Assistente ----------


def test_assistant_returns_drafts_without_saving(client, auth):
    r = client.post("/api/assistant/interpret", json={"message": "Tenho que comprar ração amanhã e pagar a internet dia 15"}, headers=auth)
    out = r.json()
    assert out["engine"] == "local"
    assert [d["type"] for d in out["drafts"]] == ["task", "payment"]
    payment = out["drafts"][1]
    assert any("valor" in a for a in payment["ambiguities"])
    assert client.get("/api/tasks", headers=auth).json() == []
    assert client.get("/api/payments", headers=auth).json() == []


def test_assistant_flags_duplicates(client, auth):
    msg = "Preciso pagar R$ 250 para minha mãe amanhã"  # sem dia fixo: o resultado não pode depender da data de hoje
    draft = client.post("/api/assistant/interpret", json={"message": msg}, headers=auth).json()["drafts"][0]
    assert draft["ambiguities"] == [] and draft["duplicate_of"] is None
    created = client.post("/api/payments", json=draft["data"], headers=auth)
    assert created.status_code == 201
    again = client.post("/api/assistant/interpret", json={"message": msg}, headers=auth).json()["drafts"][0]
    assert again["duplicate_of"] == created.json()["id"]


def test_overdue_message_switches_to_days():
    from datetime import timezone

    from app.services.overview import _until_msg

    now = datetime(2026, 12, 9, 12, 0, tzinfo=timezone.utc)
    assert _until_msg(now - timedelta(minutes=30), now, "Prazo") == "Atrasado"
    assert _until_msg(now - timedelta(hours=5), now, "Prazo") == "Atrasado há 5 horas"
    assert _until_msg(now - timedelta(hours=67), now, "Prazo") == "Atrasado há 2 dias"
