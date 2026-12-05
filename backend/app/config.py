"""Configuração da aplicação, lida de variáveis de ambiente / arquivo .env."""

from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

DEV_SECRET = "dev-insecure-change-me"
BACKEND_DIR = Path(__file__).resolve().parent.parent
ROOT_DIR = BACKEND_DIR.parent

# Ordem de leitura: os arquivos posteriores têm prioridade.
# backend/.env  <  .env.local (raiz do projeto)  <  backend/.env.local
ENV_FILES = (BACKEND_DIR / ".env", ROOT_DIR / ".env.local", BACKEND_DIR / ".env.local")


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=ENV_FILES, env_file_encoding="utf-8", extra="ignore")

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

    allow_registration: bool = True
    default_timezone: str = "America/Sao_Paulo"

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
