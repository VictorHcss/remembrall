import hashlib
from datetime import datetime, timedelta, timezone

import bcrypt
import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from .config import get_settings
from .database import get_db
from .models import User

_bearer = HTTPBearer(auto_error=False)


def hash_password(password: str) -> str:
    # bcrypt considera apenas os primeiros 72 bytes; truncamos explicitamente.
    return bcrypt.hashpw(password.encode("utf-8")[:72], bcrypt.gensalt()).decode("ascii")


def verify_password(password: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(password.encode("utf-8")[:72], hashed.encode("ascii"))
    except ValueError:
        return False


def password_fingerprint(user: User) -> str:
    """Impressão do hash atual da senha. Muda quando a senha muda, invalidando tokens antigos."""
    return hashlib.sha256(user.password_hash.encode("ascii")).hexdigest()[:16]


def create_access_token(user: User) -> str:
    s = get_settings()
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(user.id),
        "pwd": password_fingerprint(user),
        "iat": now,
        "exp": now + timedelta(minutes=s.access_token_minutes),
    }
    return jwt.encode(payload, s.jwt_secret, algorithm=s.jwt_algorithm)


def _unauthorized(detail: str = "Não autenticado") -> HTTPException:
    return HTTPException(status.HTTP_401_UNAUTHORIZED, detail=detail, headers={"WWW-Authenticate": "Bearer"})


def get_current_user(
    creds: HTTPAuthorizationCredentials | None = Depends(_bearer),
    db: Session = Depends(get_db),
) -> User:
    if creds is None:
        raise _unauthorized()
    s = get_settings()
    try:
        payload = jwt.decode(creds.credentials, s.jwt_secret, algorithms=[s.jwt_algorithm])
        user_id = int(payload["sub"])
        fingerprint = str(payload["pwd"])
    except (jwt.PyJWTError, KeyError, ValueError):
        raise _unauthorized("Sessão inválida ou expirada")
    user = db.get(User, user_id)
    if user is None:
        raise _unauthorized("Usuário não encontrado")
    if fingerprint != password_fingerprint(user):
        # A senha foi trocada depois que este token foi emitido.
        raise _unauthorized("Sessão encerrada após troca de senha")
    return user
