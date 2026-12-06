"""Notificações push: assinatura por aparelho, envio de teste e disparo pelo agendador."""

from datetime import date, timedelta
from zoneinfo import ZoneInfo

import pytest
from py_vapid import Vapid
from pywebpush import WebPushException

from app.config import get_settings
from app.services import push as push_service
from conftest import register
from scripts.generate_vapid import generate

FCM = "https://fcm.googleapis.com/fcm/send/aparelho-1"
SUB = {"endpoint": FCM, "keys": {"p256dh": "chave-publica", "auth": "segredo"}}
CRON = {"X-Cron-Secret": "segredo-do-agendador-com-tamanho-suficiente"}


def today_sp() -> date:
    from datetime import datetime

    return datetime.now(ZoneInfo("America/Sao_Paulo")).date()


class FakeResponse:
    def __init__(self, status_code: int):
        self.status_code = status_code
        self.text = ""
        self.headers = {}


@pytest.fixture()
def push_on(monkeypatch):
    """Liga o push com chaves VAPID válidas e troca o envio real por um registro das chamadas."""
    public, private = generate()
    monkeypatch.setenv("VAPID_PUBLIC_KEY", public)
    monkeypatch.setenv("VAPID_PRIVATE_KEY", private)
    monkeypatch.setenv("CRON_SECRET", CRON["X-Cron-Secret"])
    get_settings.cache_clear()
    sent: list[dict] = []
    gone: set[str] = set()

    def fake_webpush(subscription_info, data, **kwargs):
        if subscription_info["endpoint"] in gone:
            raise WebPushException("Gone", response=FakeResponse(410))
        sent.append({"endpoint": subscription_info["endpoint"], "data": data, **kwargs})

    monkeypatch.setattr(push_service, "webpush", fake_webpush)
    yield {"sent": sent, "gone": gone, "public": public}
    get_settings.cache_clear()


@pytest.fixture()
def push_off():
    get_settings.cache_clear()
    yield
    get_settings.cache_clear()


def overdue_payment(client, auth, payee="Internet"):
    body = {"payee": payee, "amount": "99.90", "due_date": (today_sp() - timedelta(days=2)).isoformat()}
    r = client.post("/api/payments", json=body, headers=auth)
    assert r.status_code == 201, r.text
    return r.json()


def test_vapid_keys_are_accepted_by_webpush_library():
    public, private = generate()
    vapid = Vapid.from_string(private)
    assert vapid.public_key is not None
    assert len(public) == 87  # ponto EC não comprimido (65 bytes) em base64url


def test_push_disabled_without_keys(client, auth, push_off):
    assert client.get("/api/push/public-key", headers=auth).status_code == 503
    assert client.post("/api/push/subscriptions", json=SUB, headers=auth).status_code == 503


def test_public_key(client, auth, push_on):
    r = client.get("/api/push/public-key", headers=auth)
    assert r.status_code == 200 and r.json()["public_key"] == push_on["public"]


@pytest.mark.parametrize(
    "endpoint",
    ["http://fcm.googleapis.com/x", "https://exemplo.com/push", "https://fcm.googleapis.com.evil.com/x", "https://localhost/x"],
)
def test_subscribe_rejects_unknown_push_services(client, auth, push_on, endpoint):
    r = client.post("/api/push/subscriptions", json={**SUB, "endpoint": endpoint}, headers=auth)
    assert r.status_code == 422


def test_subscribe_is_idempotent_and_test_push(client, auth, push_on):
    assert client.post("/api/push/test", headers=auth).status_code == 404
    for _ in range(2):
        assert client.post("/api/push/subscriptions", json=SUB, headers=auth).status_code == 204
    r = client.post("/api/push/test", headers=auth)
    assert r.json() == {"sent": 1, "failed": 0, "removed": 0}  # um aparelho, mesmo assinando duas vezes
    assert "Tudo certo" in push_on["sent"][0]["data"]


def test_unsubscribe(client, auth, push_on):
    client.post("/api/push/subscriptions", json=SUB, headers=auth)
    assert client.request("DELETE", "/api/push/subscriptions", json={"endpoint": FCM}, headers=auth).status_code == 204
    assert client.post("/api/push/test", headers=auth).status_code == 404


def test_dispatch_requires_secret(client, push_on):
    assert client.post("/api/internal/dispatch").status_code == 401
    assert client.post("/api/internal/dispatch", headers={"X-Cron-Secret": "errado"}).status_code == 401
    assert client.post("/api/internal/dispatch", headers=CRON).status_code == 200


def test_dispatch_sends_each_notice_once(client, auth, push_on):
    client.post("/api/push/subscriptions", json=SUB, headers=auth)
    overdue_payment(client, auth)
    first = client.post("/api/internal/dispatch", headers=CRON).json()
    assert first["notifications"] == 1 and first["sent"] == 1
    payload = push_on["sent"][-1]["data"]
    assert "Internet" in payload and "/pagamentos" in payload
    second = client.post("/api/internal/dispatch", headers=CRON).json()
    assert second["notifications"] == 0 and len(push_on["sent"]) == 1


def test_existing_notices_are_not_resent_when_activating(client, auth, push_on):
    overdue_payment(client, auth)  # já aparece no sino antes de ativar o push
    client.post("/api/push/subscriptions", json=SUB, headers=auth)
    assert client.post("/api/internal/dispatch", headers=CRON).json()["notifications"] == 0


def test_dismissed_notices_are_not_sent(client, auth, push_on):
    client.post("/api/push/subscriptions", json=SUB, headers=auth)
    overdue_payment(client, auth)
    key = client.get("/api/notifications", headers=auth).json()[0]["key"]
    client.post("/api/notifications/dismiss", json={"key": key}, headers=auth)
    assert client.post("/api/internal/dispatch", headers=CRON).json()["notifications"] == 0


def test_expired_subscription_is_removed(client, auth, push_on):
    client.post("/api/push/subscriptions", json=SUB, headers=auth)
    push_on["gone"].add(FCM)
    overdue_payment(client, auth)
    r = client.post("/api/internal/dispatch", headers=CRON).json()
    assert r["removed"] == 1 and r["sent"] == 0
    assert client.post("/api/push/test", headers=auth).status_code == 404


def test_users_only_receive_their_own_notices(client, push_on):
    a = register(client, "a@example.com")
    b = register(client, "b@example.com")
    client.post("/api/push/subscriptions", json=SUB, headers=a)
    overdue_payment(client, b, payee="Conta da B")
    assert client.post("/api/internal/dispatch", headers=CRON).json()["notifications"] == 0
    assert push_on["sent"] == []


def test_real_encryption_and_vapid_signature(monkeypatch, push_off):
    """Usa a criptografia e a assinatura VAPID reais da biblioteca; só a requisição HTTP é simulada."""
    import base64
    import os

    import pywebpush
    from cryptography.hazmat.primitives import serialization
    from cryptography.hazmat.primitives.asymmetric import ec

    from app.models import PushSubscription

    public, private = generate()
    monkeypatch.setenv("VAPID_PUBLIC_KEY", public)
    monkeypatch.setenv("VAPID_PRIVATE_KEY", private)
    get_settings.cache_clear()

    # Chaves como as que um navegador de verdade enviaria na assinatura.
    browser_key = ec.generate_private_key(ec.SECP256R1()).public_key().public_bytes(
        serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint
    )
    b64 = lambda b: base64.urlsafe_b64encode(b).rstrip(b"=").decode()
    sub = PushSubscription(endpoint=FCM, p256dh=b64(browser_key), auth=b64(os.urandom(16)))

    captured = {}

    def fake_post(url, data=None, headers=None, timeout=None, **kwargs):
        captured.update(url=url, data=data, headers=headers)
        return FakeResponse(201)

    monkeypatch.setattr(pywebpush.requests, "post", fake_post)
    assert push_service._send_one(sub, {"title": "Teste", "body": "Olá", "url": "/", "tag": "t"}) == "ok"
    assert captured["url"] == FCM
    assert captured["headers"]["content-encoding"] == "aes128gcm"
    assert captured["headers"]["authorization"].startswith("vapid t=")
    # Prioridade alta: senão o Android adia a entrega até o aparelho ser desbloqueado.
    assert {k.lower(): v for k, v in captured["headers"].items()}["urgency"] == "high"
    assert b"Teste" not in captured["data"]  # o conteúdo vai criptografado
