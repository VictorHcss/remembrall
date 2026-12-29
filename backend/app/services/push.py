"""Envio de notificações push (Web Push) para os aparelhos dos usuários.

A decisão de *o que* avisar continua em services/overview.notifications (a mesma do sino).
Este módulo é só mais um canal de entrega: envia o que ainda não foi enviado e registra o envio.
"""

import json
import logging
from dataclasses import dataclass
from datetime import timedelta

import requests
from pywebpush import WebPushException, webpush
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from ..config import get_settings
from ..models import NotificationDelivery, PushSubscription, User
from ..schemas import NotificationOut
from .overview import notifications
from .timeutils import now_utc

log = logging.getLogger(__name__)

ROUTES = {"payment": "/pagamentos", "task": "/tarefas", "reminder": "/lembretes", "appointment": "/compromissos"}
MAX_PER_USER_PER_RUN = 5  # evita uma enxurrada de avisos de uma vez; o restante vai na próxima rodada
DELIVERY_RETENTION = timedelta(days=60)
TTL_SECONDS = 6 * 60 * 60  # aviso que não chegou em 6 h (aparelho desligado) é descartado pelo serviço de push


@dataclass
class SendResult:
    sent: int = 0
    failed: int = 0
    removed: int = 0


def payload_for(n: NotificationOut) -> dict:
    url = f"/parceladas?focus={n.purchase_id}" if n.purchase_id else ROUTES[n.type]
    return {"title": n.title, "body": n.message, "url": url, "tag": n.key}


def _send_one(sub: PushSubscription, payload: dict) -> str:
    """Envia para um aparelho. Retorna "ok", "gone" (assinatura não existe mais) ou "error"."""
    s = get_settings()
    try:
        webpush(
            subscription_info={"endpoint": sub.endpoint, "keys": {"p256dh": sub.p256dh, "auth": sub.auth}},
            data=json.dumps(payload, ensure_ascii=False),
            vapid_private_key=s.vapid_private_key,
            vapid_claims={"sub": s.vapid_subject},  # dicionário novo a cada envio: a biblioteca o altera
            ttl=TTL_SECONDS,
            # Sem "high", o Android (modo soneca) segura o aviso até o aparelho ser usado.
            headers={"Urgency": "high"},
            timeout=10,
        )
        return "ok"
    except WebPushException as exc:
        status = exc.response.status_code if exc.response is not None else None
        if status in (404, 410):  # o usuário revogou a permissão ou desinstalou o app
            return "gone"
        log.warning("Falha no push (%s) para a assinatura %s.", status, sub.id)
        return "error"
    except requests.RequestException as exc:
        log.warning("Falha de rede no push para a assinatura %s (%s).", sub.id, type(exc).__name__)
        return "error"


def send_to_user(db: Session, user_id: int, payload: dict) -> SendResult:
    result = SendResult()
    subs = db.scalars(select(PushSubscription).where(PushSubscription.user_id == user_id)).all()
    for sub in subs:
        outcome = _send_one(sub, payload)
        if outcome == "ok":
            sub.last_success_at = now_utc()
            result.sent += 1
        elif outcome == "gone":
            db.delete(sub)
            result.removed += 1
        else:
            result.failed += 1
    db.commit()
    return result


def mark_current_as_delivered(db: Session, user: User) -> None:
    """Ao ativar o primeiro aparelho, os avisos que já estão no sino não são reenviados por push."""
    known = set(db.scalars(select(NotificationDelivery.key).where(NotificationDelivery.user_id == user.id)))
    for n in notifications(db, user):
        if n.key not in known:
            db.add(NotificationDelivery(user_id=user.id, key=n.key))
    db.commit()


@dataclass
class DispatchResult:
    users: int = 0
    notifications: int = 0
    sent: int = 0
    failed: int = 0
    removed: int = 0


def dispatch(db: Session) -> DispatchResult:
    """Envia, para cada usuário com aparelho ativado, os avisos que ainda não foram enviados."""
    out = DispatchResult()
    db.execute(delete(NotificationDelivery).where(NotificationDelivery.sent_at < now_utc() - DELIVERY_RETENTION))
    db.commit()
    user_ids = db.scalars(select(PushSubscription.user_id).distinct()).all()
    for user_id in user_ids:
        user = db.get(User, user_id)
        if user is None:
            continue
        out.users += 1
        delivered = set(db.scalars(select(NotificationDelivery.key).where(NotificationDelivery.user_id == user.id)))
        pending = [n for n in notifications(db, user) if n.key not in delivered][:MAX_PER_USER_PER_RUN]
        for n in pending:
            r = send_to_user(db, user.id, payload_for(n))
            out.sent += r.sent
            out.failed += r.failed
            out.removed += r.removed
            if r.sent:
                db.add(NotificationDelivery(user_id=user.id, key=n.key))
                db.commit()
                out.notifications += 1
            elif not r.failed:
                break  # nenhum aparelho restante para este usuário
    return out
