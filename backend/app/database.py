from collections.abc import Iterator
from datetime import datetime, timezone

from sqlalchemy import DateTime, create_engine, make_url
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker
from sqlalchemy.types import TypeDecorator

from .config import get_settings


class UTCDateTime(TypeDecorator):
    """Armazena datetimes sempre em UTC e devolve objetos com fuso (aware).

    Recusa datetimes "naive" para evitar ambiguidades de fuso horário.
    No SQLite (sem suporte a fuso), grava UTC sem tzinfo e o restaura na leitura.
    """

    impl = DateTime(timezone=True)
    cache_ok = True

    def process_bind_param(self, value: datetime | None, dialect):
        if value is None:
            return None
        if value.tzinfo is None:
            raise ValueError("Datetime sem fuso horário não é permitido")
        value = value.astimezone(timezone.utc)
        if dialect.name == "sqlite":
            return value.replace(tzinfo=None)
        return value

    def process_result_value(self, value: datetime | None, dialect):
        if value is None:
            return None
        if value.tzinfo is None:
            return value.replace(tzinfo=timezone.utc)
        return value.astimezone(timezone.utc)


class Base(DeclarativeBase):
    pass


def make_engine(url: str) -> Engine:
    if url.startswith("sqlite"):
        return create_engine(url, connect_args={"check_same_thread": False}, pool_pre_ping=True)
    parsed = make_url(url)
    if parsed.host == "localhost":
        # No Windows, "localhost" tenta IPv6 (::1) primeiro; o PostgreSQL do Docker escuta só em
        # 127.0.0.1, o que atrasa cada nova conexão em vários segundos.
        parsed = parsed.set(host="127.0.0.1")
    return create_engine(parsed, connect_args={"connect_timeout": 10}, pool_pre_ping=True)


engine = make_engine(get_settings().database_url)
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


def get_db() -> Iterator[Session]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
