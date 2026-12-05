"""Configuração de produção e migrações do banco."""

from pathlib import Path

import pytest
from alembic import command
from alembic.autogenerate import compare_metadata
from alembic.config import Config
from alembic.migration import MigrationContext
from pydantic import ValidationError
from sqlalchemy import create_engine, inspect
from sqlalchemy.pool import StaticPool

from app.config import Settings, normalize_database_url
from app.database import Base

ALEMBIC_INI = Path(__file__).resolve().parent.parent / "alembic.ini"
STRONG = "x" * 40
PG = "postgresql+psycopg://u:s@db.example.com/lembrol"


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("postgres://u:s@h/db?sslmode=require", "postgresql+psycopg://u:s@h/db?sslmode=require"),
        ("postgresql://u:s@h/db", "postgresql+psycopg://u:s@h/db"),
        ("postgresql+psycopg://u:s@h/db", "postgresql+psycopg://u:s@h/db"),
        ("sqlite:///./x.db", "sqlite:///./x.db"),
    ],
)
def test_normalize_database_url(raw, expected):
    assert normalize_database_url(raw) == expected


def prod(**overrides) -> Settings:
    values = {"environment": "production", "database_url": PG, "jwt_secret": STRONG,
              "cors_origins": "https://lembrol.vercel.app"} | overrides
    return Settings(_env_file=None, **values)


def test_production_accepts_safe_config():
    s = prod(database_url="postgres://u:s@db.example.com/lembrol")
    assert s.is_production and s.database_url.startswith("postgresql+psycopg://")


@pytest.mark.parametrize(
    ("override", "fragment"),
    [
        ({"database_url": "sqlite:///./x.db"}, "DATABASE_URL"),
        ({"jwt_secret": "curto"}, "JWT_SECRET"),
        ({"cors_origins": "http://localhost:5173"}, "CORS_ORIGINS"),
        ({"vapid_public_key": "pub", "vapid_private_key": "priv"}, "VAPID_SUBJECT"),
    ],
)
def test_production_rejects_unsafe_config(override, fragment):
    with pytest.raises(ValidationError, match=fragment):
        prod(**override)


def test_development_allows_defaults():
    s = Settings(_env_file=None, environment="development", jwt_secret="curto")
    assert not s.is_production and s.weak_secret


def test_migrations_match_models():
    """As migrações criam exatamente o esquema descrito nos modelos (nenhuma migração esquecida)."""
    engine = create_engine("sqlite://", poolclass=StaticPool)
    cfg = Config(str(ALEMBIC_INI))
    with engine.begin() as conn:
        cfg.attributes["connection"] = conn
        command.upgrade(cfg, "head")
    with engine.connect() as conn:
        diff = compare_metadata(MigrationContext.configure(conn), Base.metadata)
    assert diff == [], f"Modelos e migrações divergem: {diff}"
    assert "alembic_version" in inspect(engine).get_table_names()


@pytest.mark.parametrize("subject", ["https://lembrol.vercel.app", "https://lembrol.vercel.app/", "mailto:eu@exemplo.com"])
def test_vapid_subject_accepted(subject):
    assert Settings(_env_file=None, vapid_subject=subject).vapid_subject == subject.rstrip("/")


@pytest.mark.parametrize("subject", ["https://github.com/usuario/repo", "eu@exemplo.com", "http://lembrol.app"])
def test_vapid_subject_rejected(subject):
    with pytest.raises(ValidationError, match="VAPID_SUBJECT"):
        Settings(_env_file=None, vapid_subject=subject)
