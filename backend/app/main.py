import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy.exc import IntegrityError

from .config import DEV_SECRET, get_settings
from .database import Base, engine
from .routers import appointments, assistant, auth, overview, payments, reminders, tasks

log = logging.getLogger("lembrol")


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings = get_settings()
    if settings.jwt_secret == DEV_SECRET or len(settings.jwt_secret) < 32:
        log.warning("JWT_SECRET fraco ou padrão. Use um segredo com 32+ caracteres antes de usar com dados reais.")
    Base.metadata.create_all(bind=engine)
    yield


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title="Lembrol API",
        description="Para que você nunca esqueça o que realmente importa.",
        version="1.0.0",
        lifespan=lifespan,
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

    for r in (auth, reminders, tasks, payments, appointments, overview, assistant):
        app.include_router(r.router, prefix="/api")

    @app.get("/api/health", tags=["meta"])
    def health():
        return {"status": "ok"}

    return app


app = create_app()
