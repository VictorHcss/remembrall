from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import User
from ..schemas import AssistantIn, AssistantOut
from ..security import get_current_user
from ..services.assistant.service import interpret

router = APIRouter(prefix="/assistant", tags=["assistant"])


@router.post("/interpret", response_model=AssistantOut)
def interpret_message(body: AssistantIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Interpreta uma mensagem e devolve rascunhos. Nada é salvo sem confirmação do usuário;
    o frontend grava cada rascunho confirmado pelos endpoints normais de cadastro."""
    return interpret(db, user, body.message)
