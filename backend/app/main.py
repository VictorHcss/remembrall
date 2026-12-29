import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy.exc import IntegrityError

from .config import get_settings
from .routers import appointments, assistant, auth, overview, payments, purchases, push, reminders, tasks

log = logging.getLogger("lembrol")


@asynccontextmanager
async def lifespan(app: FastAPI):
    # As tabelas são criadas e atualizadas pelas migrações (Alembic), não aqui.
    if get_settings().weak_secret:
        log.warning("JWT_SECRET fraco ou padrão. Use um segredo com 32+ caracteres antes de usar com dados reais.")
    yield


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title="Lembrol API",
        description="Para que você nunca esqueça o que realmente importa.",
        version="1.0.0",
        lifespan=lifespan,
        # Em produção a documentação interativa fica desligada: não expõe o mapa da API.
        docs_url=None if settings.is_production else "/docs",
        redoc_url=None if settings.is_production else "/redoc",
        openapi_url=None if settings.is_production else "/openapi.json",
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=False,
        allow_methods=["*"],
        allow_headers=["Authorization", "Content-Type"],
    )

    @app.exception_handler(IntegrityError)
    async def integrity_handler(_: Request, exc: IntegrityError):
        # Última barreira contra duplicidades (ex.: duas requisições simultâneas).
        return JSONResponse(status_code=409, content={"detail": {"message": "Este item já existe."}})

    for r in (auth, reminders, tasks, payments, purchases, appointments, overview, assistant, push):
        app.include_router(r.router, prefix="/api")
    app.include_router(push.internal, prefix="/api")

    @app.get("/api/health", tags=["meta"])
    def health():
        return {"status": "ok"}

    return app


app = create_app()
