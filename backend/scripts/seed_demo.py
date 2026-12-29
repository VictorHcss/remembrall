"""Cria uma conta de demonstração com alguns dados de exemplo, usando a API.

Uso (com o backend rodando):
    python scripts/seed_demo.py [http://127.0.0.1:8000]

Conta criada: demo@example.com / lembrol-demo-123
"""

import sys
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

import httpx

BASE = (sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8000").rstrip("/") + "/api"
EMAIL, PASSWORD = "demo@example.com", "lembrol-demo-123"
TZ = ZoneInfo("America/Sao_Paulo")


def main() -> None:
    c = httpx.Client(base_url=BASE, timeout=10)
    r = c.post("/auth/register", json={"name": "Neville", "email": EMAIL, "password": PASSWORD, "timezone": TZ.key})
    if r.status_code == 409:
        r = c.post("/auth/login", json={"email": EMAIL, "password": PASSWORD})
    r.raise_for_status()
    c.headers["Authorization"] = f"Bearer {r.json()['access_token']}"

    now = datetime.now(TZ).replace(minute=0, second=0, microsecond=0)
    today = now.date()

    def at(days: int, hour: int) -> str:
        return datetime.combine(today + timedelta(days=days), datetime.min.time(), TZ).replace(hour=hour).isoformat()

    items = [
        ("/payments", {"payee": "Internet", "amount": "119.90", "due_date": (today + timedelta(days=2)).isoformat(), "recurrence": "monthly", "payment_method": "boleto"}),
        ("/payments", {"payee": "Mãe", "amount": "250.00", "due_date": (today + timedelta(days=6)).isoformat(), "payment_method": "pix"}),
        ("/payments", {"payee": "Cartão de crédito", "amount": "1432.18", "due_date": (today - timedelta(days=1)).isoformat()}),
        ("/payments", {"payee": "Aluguel", "amount": "1800.00", "due_date": date(today.year, today.month, 5).isoformat() if today.day < 5 else (today.replace(day=1) + timedelta(days=35)).replace(day=5).isoformat(), "recurrence": "monthly"}),
        ("/purchases", {"title": "Notebook", "total": "4199.90", "installments_count": 10, "paid_installments": 3, "responsible": "Neville", "payment_method": "credit_card", "purchase_date": (today - timedelta(days=100)).isoformat(), "first_due_date": (today - timedelta(days=85)).isoformat()}),
        ("/purchases", {"title": "Geladeira", "total": "2500.00", "installments_count": 6, "responsible": "Vó Augusta", "payment_method": "boleto", "purchase_date": (today - timedelta(days=5)).isoformat(), "first_due_date": (today + timedelta(days=12)).isoformat()}),
        ("/tasks", {"title": "Comprar ração", "category": "shopping", "due_at": at(1, 18), "priority": "medium"}),
        ("/tasks", {"title": "Entregar documento no cartório", "category": "personal", "due_at": at(3, 17), "priority": "high"}),
        ("/tasks", {"title": "Estudar Herbologia — capítulo 4", "category": "studies", "priority": "low"}),
        ("/reminders", {"title": "Regar a Mimbulus mimbletonia", "category": "personal", "remind_at": at(0, 20), "recurrence": "daily"}),
        ("/reminders", {"title": "Aniversário da vó Augusta", "category": "family", "remind_at": at(9, 9), "priority": "high"}),
        ("/appointments", {"title": "Consulta com a dentista", "kind": "medical", "starts_at": at(4, 14), "location": "Clínica Sorriso"}),
        ("/appointments", {"title": "Reunião de planejamento", "kind": "meeting", "starts_at": at(1, 10), "location": "Online"}),
    ]
    for path, body in items:
        res = c.post(path, json=body)
        print(path, res.status_code, "(já existia)" if res.status_code == 409 else "")
    print(f"\nPronto. Entre com {EMAIL}")


if __name__ == "__main__":
    main()
