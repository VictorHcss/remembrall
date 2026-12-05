"""Notificações push: ativação por aparelho, envio de teste e disparo pelo agendador."""

import secrets
from dataclasses import asdict

from fastapi import APIRouter, Depends, Header, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import get_settings
from ..database import get_db
from ..models import PushSubscription, User
from ..schemas import DispatchOut, PushEndpointIn, PushKeyOut, PushSubscriptionIn, PushTestOut
from ..security import get_current_user
from ..services import push as svc

router = APIRouter(prefix="/push", tags=["push"])
internal = APIRouter(prefix="/internal", tags=["internal"])


def _require_push() -> None:
    if not get_settings().push_enabled:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Notificações push não configuradas no servidor")


@router.get("/public-key", response_model=PushKeyOut)
def public_key():
    _require_push()
    return PushKeyOut(public_key=get_settings().vapid_public_key)


@router.post("/subscriptions", status_code=status.HTTP_204_NO_CONTENT)
def subscribe(
    body: PushSubscriptionIn,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _require_push()
    first_device = db.scalar(select(PushSubscription.id).where(PushSubscription.user_id == user.id).limit(1)) is None
    sub = db.scalar(select(PushSubscription).where(PushSubscription.endpoint == body.endpoint))
    if sub is None:
        sub = PushSubscription(endpoint=body.endpoint)
        db.add(sub)
    # O mesmo aparelho pode trocar de conta: a assinatura passa a ser do usuário atual.
    sub.user_id = user.id
    sub.p256dh = body.keys.p256dh
    sub.auth = body.keys.auth
    sub.user_agent = (request.headers.get("user-agent") or "")[:255] or None
    db.commit()
    if first_device:
        svc.mark_current_as_delivered(db, user)


@router.delete("/subscriptions", status_code=status.HTTP_204_NO_CONTENT)
def unsubscribe(body: PushEndpointIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    sub = db.scalar(
        select(PushSubscription).where(PushSubscription.endpoint == body.endpoint, PushSubscription.user_id == user.id)
    )
    if sub is not None:
        db.delete(sub)
        db.commit()


@router.post("/test", response_model=PushTestOut)
def send_test(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    _require_push()
    if db.scalar(select(PushSubscription.id).where(PushSubscription.user_id == user.id).limit(1)) is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Nenhum aparelho com avisos ativados")
    payload = {
        "title": "Lembrol",
        "body": "Tudo certo! Os avisos vão chegar neste aparelho.",
        "url": "/configuracoes",
        "tag": "lembrol-teste",
    }
    return PushTestOut(**asdict(svc.send_to_user(db, user.id, payload)))


@internal.post("/dispatch", response_model=DispatchOut)
def dispatch(x_cron_secret: str | None = Header(default=None), db: Session = Depends(get_db)):
    """Chamado pelo agendador externo (ex.: a cada 15 min). Protegido por um segredo no cabeçalho."""
    expected = get_settings().cron_secret
    if not expected:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "CRON_SECRET não configurado")
    if not x_cron_secret or not secrets.compare_digest(x_cron_secret, expected):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Não autorizado")
    _require_push()
    return DispatchOut(**asdict(svc.dispatch(db)))
