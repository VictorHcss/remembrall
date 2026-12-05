"""Configuração da aplicação, lida de variáveis de ambiente / arquivo .env."""

import re
from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

DEV_SECRET = "dev-insecure-change-me"
BACKEND_DIR = Path(__file__).resolve().parent.parent
ROOT_DIR = BACKEND_DIR.parent

# Ordem de leitura: os arquivos posteriores têm prioridade.
# backend/.env  <  .env.local (raiz do projeto)  <  backend/.env.local
ENV_FILES = (BACKEND_DIR / ".env", ROOT_DIR / ".env.local", BACKEND_DIR / ".env.local")
MIN_SECRET_LENGTH = 32


def normalize_database_url(url: str) -> str:
    """Aceita as URLs no formato dos provedores (Neon, Render, Supabase) e indica o driver psycopg 3.

    Ex.: ``postgres://u:s@host/db?sslmode=require`` -> ``postgresql+psycopg://u:s@host/db?sslmode=require``
    """
    for prefix in ("postgres://", "postgresql://"):
        if url.startswith(prefix):
            return "postgresql+psycopg://" + url[len(prefix):]
    return url


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=ENV_FILES, env_file_encoding="utf-8", extra="ignore")

    # "production" ativa as checagens de segurança abaixo e desliga a documentação interativa.
    environment: Literal["development", "production"] = "development"

    # PostgreSQL em produção: postgresql+psycopg://user:pass@localhost:5432/lembrol
    # SQLite é aceito para desenvolvimento rápido e testes.
    database_url: str = f"sqlite:///{(BACKEND_DIR / 'lembrol.db').as_posix()}"

    jwt_secret: str = DEV_SECRET
    jwt_algorithm: str = "HS256"
    access_token_minutes: int = 60 * 24 * 7

    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"

    # Integração opcional com Gemini. Sem chave, o assistente usa o interpretador local.
    gemini_api_key: str | None = None
    gemini_model: str = "gemini-3.5-flash"
    gemini_timeout_seconds: float = 20.0

    # Notificações push (Web Push). Gere as chaves com: python -m scripts.generate_vapid
    vapid_public_key: str | None = None
    vapid_private_key: str | None = None
    # Contato exigido pelo padrão Web Push: "mailto:voce@exemplo.com" ou o endereço do site
    # (https://dominio, sem caminho). Em produção use o endereço público do Lembrol.
    vapid_subject: str = "https://localhost"
    # Segredo que o agendador envia ao chamar o disparo de avisos (/api/internal/dispatch).
    cron_secret: str | None = None

    allow_registration: bool = True
    default_timezone: str = "America/Sao_Paulo"

    @field_validator("database_url")
    @classmethod
    def _normalize_url(cls, v: str) -> str:
        return normalize_database_url(v.strip())

    @field_validator("vapid_subject")
    @classmethod
    def _check_subject(cls, v: str) -> str:
        v = v.strip().rstrip("/")
        if not re.fullmatch(r"mailto:[^@\s]+@[^@\s]+\.[^@\s]+|https://[\w.-]+\.[a-z]{2,}|https://localhost", v, re.I):
            raise ValueError("VAPID_SUBJECT deve ser mailto:email ou https://dominio (sem caminho)")
        return v

    @model_validator(mode="after")
    def _check_production(self) -> "Settings":
        """Em produção, recusa iniciar com configurações inseguras em vez de falhar em silêncio."""
        if not self.is_production:
            return self
        problems = []
        if self.database_url.startswith("sqlite"):
            problems.append("DATABASE_URL deve apontar para o PostgreSQL (o disco do servidor é temporário)")
        if self.jwt_secret == DEV_SECRET or len(self.jwt_secret) < MIN_SECRET_LENGTH:
            problems.append(f"JWT_SECRET precisa ter {MIN_SECRET_LENGTH}+ caracteres e não pode ser o padrão")
        if any("localhost" in o or "127.0.0.1" in o for o in self.cors_origin_list):
            problems.append("CORS_ORIGINS não deve conter endereços locais em produção")
        if self.push_enabled and "localhost" in self.vapid_subject:
            problems.append("VAPID_SUBJECT deve ser o endereço público do Lembrol ou um mailto:")
        if problems:
            raise ValueError("Configuração inválida para produção: " + "; ".join(problems))
        return self

    @property
    def push_enabled(self) -> bool:
        return bool(self.vapid_public_key and self.vapid_private_key)

    @property
    def is_production(self) -> bool:
        return self.environment == "production"

    @property
    def weak_secret(self) -> bool:
        return self.jwt_secret == DEV_SECRET or len(self.jwt_secret) < MIN_SECRET_LENGTH

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
