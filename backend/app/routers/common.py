from typing import TypeVar

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from ..models import User

T = TypeVar("T")

NOT_FOUND = "Item não encontrado"


def get_owned(db: Session, model: type[T], item_id: int, user: User) -> T:
    item = db.get(model, item_id)
    if item is None or getattr(item, "user_id", None) != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, NOT_FOUND)
    return item


def conflict(message: str, existing_id: int) -> HTTPException:
    return HTTPException(status.HTTP_409_CONFLICT, detail={"message": message, "existing_id": existing_id})


def like(q: str) -> str:
    escaped = q.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return f"%{escaped}%"
