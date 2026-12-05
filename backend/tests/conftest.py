import os

# Valores fixos para os testes: variáveis de ambiente têm prioridade sobre os arquivos .env, então
# as configurações locais do desenvolvedor (chaves, cadastro fechado etc.) não interferem.
os.environ.update(
    {
        "ENVIRONMENT": "development",
        "DATABASE_URL": "sqlite://",
        "JWT_SECRET": "test-secret-with-enough-length-for-hs256-ok",
        "ALLOW_REGISTRATION": "true",
        "GEMINI_API_KEY": "",
        "VAPID_PUBLIC_KEY": "",
        "VAPID_PRIVATE_KEY": "",
        "VAPID_SUBJECT": "https://localhost",
        "CRON_SECRET": "",
    }
)

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database import Base, get_db
from app.main import app


@pytest.fixture(autouse=True)
def _reset_login_limiter():
    from app.services.ratelimit import login_limiter

    login_limiter.clear()
    yield
    login_limiter.clear()


@pytest.fixture()
def db_session_factory():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    factory = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
    yield factory
    engine.dispose()


@pytest.fixture()
def client(db_session_factory):
    def override():
        db = db_session_factory()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override
    yield TestClient(app)
    app.dependency_overrides.clear()


def register(client: TestClient, email: str = "neville@hogwarts.edu", tz: str = "America/Sao_Paulo") -> dict:
    r = client.post(
        "/api/auth/register",
        json={"name": "Neville", "email": email, "password": "mimbulus123", "timezone": tz},
    )
    assert r.status_code == 201, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


@pytest.fixture()
def auth(client):
    return register(client)
