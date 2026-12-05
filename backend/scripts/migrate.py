"""Aplica as migrações do banco (alembic upgrade head).

Uso, a partir da pasta backend:
    python -m scripts.migrate           aplica as migrações pendentes
    python -m scripts.migrate --check   aplica e confere se o banco ficou igual aos modelos (usado no CI)

Bancos criados antes da adoção do Alembic (pelo antigo create_all) já têm as tabelas, mas não
têm o registro de versão. Nesse caso o script marca o banco como estando na migração inicial
(stamp) antes de aplicar as seguintes, sem recriar nem apagar nada.
"""

import sys
from pathlib import Path

from alembic import command
from alembic.autogenerate import compare_metadata
from alembic.config import Config
from alembic.migration import MigrationContext
from sqlalchemy import inspect

from app import models  # noqa: F401  (registra as tabelas no metadata)
from app.database import Base, engine

BASELINE = "0001"
ALEMBIC_INI = Path(__file__).resolve().parent.parent / "alembic.ini"


def main(check: bool = False) -> int:
    cfg = Config(str(ALEMBIC_INI))
    tables = set(inspect(engine).get_table_names())
    if "users" in tables and "alembic_version" not in tables:
        print(f"Banco existente sem controle de versão: marcando como migração {BASELINE}.")
        command.stamp(cfg, BASELINE)
    command.upgrade(cfg, "head")
    print("Banco atualizado.")
    if check:
        with engine.connect() as conn:
            diff = compare_metadata(MigrationContext.configure(conn), Base.metadata)
        if diff:
            print("Os modelos têm mudanças sem migração:", *diff, sep="\n  ")
            return 1
        print("Esquema do banco confere com os modelos.")
    return 0


if __name__ == "__main__":
    sys.exit(main(check="--check" in sys.argv[1:]))
