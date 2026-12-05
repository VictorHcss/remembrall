"""Orquestra o assistente: interpreta a mensagem (Gemini ou local) e monta rascunhos.

Nada é salvo aqui. Os rascunhos voltam ao usuário, que confirma ou ajusta antes de gravar.
"""

import json
import logging
from datetime import date, datetime, time
from decimal import Decimal, InvalidOperation

import httpx
from sqlalchemy.orm import Session

from ...config import get_settings
from ...models import Recurrence, User
from ...schemas import AssistantOut, Draft
from .. import items as svc
from ..recurrence import next_datetime
from ..timeutils import now_utc, today_for, user_tz
from .local_parser import Fields, parse as local_parse

log = logging.getLogger(__name__)

TYPE_LABEL = {"payment": "pagamento", "task": "tarefa", "reminder": "lembrete", "appointment": "compromisso"}
CATEGORIES = {"personal", "work", "studies", "finance", "family", "shopping", "other"}
PRIORITIES = {"low", "medium", "high"}
RECURRENCES = {"none", "daily", "weekly", "monthly", "yearly"}
KINDS = {"medical", "meeting", "event", "trip", "other"}
METHODS = {"pix", "boleto", "credit_card", "debit_card", "cash", "transfer", "auto_debit", "other"}
DEFAULT_TIME = time(9, 0)


def _combine(d: date, t: time, user: User) -> str:
    return datetime.combine(d, t, tzinfo=user_tz(user)).isoformat()


def to_draft(f: Fields, user: User, db: Session) -> Draft:
    amb = list(dict.fromkeys(f.ambiguities))
    data: dict = {}
    dup = None
    category = f.category if f.category in CATEGORIES else "personal"
    priority = f.priority if f.priority in PRIORITIES else "medium"
    recurrence = f.recurrence if f.recurrence in RECURRENCES else "none"

    if f.type == "payment":
        if not f.payee:
            amb.append("Para quem (ou qual conta) é o pagamento?")
        if f.amount is None:
            amb.append("Qual é o valor do pagamento?")
        if f.date is None:
            amb.append("Qual é a data de vencimento?")
        data = {
            "payee": f.payee or "",
            "amount": str(f.amount) if f.amount is not None else None,
            "due_date": f.date.isoformat() if f.date else None,
            "description": f.description,
            "payment_method": f.payment_method if f.payment_method in METHODS else None,
            "recurrence": recurrence,
        }
        if f.payee and f.amount is not None and f.date:
            dup = svc.duplicate_payment(db, user, f.payee, f.amount, f.date)

    elif f.type == "task":
        due = None
        if f.date:
            due_t = f.time or time(23, 59)
            due = datetime.combine(f.date, due_t, tzinfo=user_tz(user))
        if recurrence != "none" and due is None:
            amb.append("Tarefas recorrentes precisam de um prazo.")
        data = {
            "title": f.title or "",
            "description": f.description,
            "category": category,
            "due_at": due.isoformat() if due else None,
            "priority": priority,
            "recurrence": recurrence,
        }
        if f.title:
            dup = svc.duplicate_task(db, user, f.title, due)

    elif f.type == "reminder":
        remind = None
        if f.date is None:
            amb.append("Quando devo lembrar você?")
        else:
            if f.time is None:
                amb.append("Horário não informado; usei 09:00.")
            remind = datetime.combine(f.date, f.time or DEFAULT_TIME, tzinfo=user_tz(user))
            if recurrence != "none":
                # Lembrete recorrente cujo horário de hoje já passou: começa na próxima ocorrência.
                for _ in range(400):
                    if remind >= now_utc():
                        break
                    remind = next_datetime(remind, Recurrence(recurrence), user_tz(user)).astimezone(user_tz(user))
            if remind < now_utc():
                amb.append("Esse horário já passou. Ajuste se necessário.")
        data = {
            "title": f.title or "",
            "description": f.description,
            "category": category,
            "remind_at": remind.isoformat() if remind else None,
            "priority": priority,
            "recurrence": recurrence,
        }
        if f.title and remind:
            dup = svc.duplicate_reminder(db, user, f.title, remind)

    else:  # appointment
        starts = None
        if f.date is None:
            amb.append("Qual é a data do compromisso?")
        else:
            if f.time is None:
                amb.append("Horário não informado; usei 09:00.")
            starts = datetime.combine(f.date, f.time or DEFAULT_TIME, tzinfo=user_tz(user))
        data = {
            "title": f.title or "",
            "kind": f.kind if f.kind in KINDS else "other",
            "starts_at": starts.isoformat() if starts else None,
            "ends_at": None,
            "location": f.location,
            "description": f.description,
        }
        if f.title and starts:
            dup = svc.duplicate_appointment(db, user, f.title, starts)

    if f.type != "payment" and not data.get("title"):
        amb.append("Qual é o título?")
    if dup is not None:
        amb.append(f"Parece que você já cadastrou este {TYPE_LABEL[f.type]}.")
    return Draft(type=f.type, data=data, ambiguities=amb, duplicate_of=dup.id if dup else None, source=f.source)


# ---------- Gemini ----------

PROMPT = """Você é o Lembrol, um assistente pessoal que organiza lembretes em português do Brasil.
Hoje é {today} ({weekday}), fuso horário {tz}.
Extraia TODOS os pedidos da mensagem do usuário. Cada pedido vira um item:
- "payment": algo a pagar (conta, boleto, transferência, valor para alguém).
- "task": algo a fazer (comprar, ligar, entregar, estudar, resolver, marcar consulta...).
- "appointment": evento com data/hora marcada (consulta, reunião, viagem, festa...).
- "reminder": pedido explícito para ser lembrado de algo em um momento.
Regras:
- Resolva datas relativas ("amanhã", "dia 10", "sexta") para YYYY-MM-DD. "dia N" sem mês = próximo dia N a partir de hoje.
- Não invente dados. Se faltar valor, data ou destinatário, use null e descreva a dúvida em "ambiguities" (em português).
- Se tiver que supor algo (ex.: o mês), registre a suposição em "ambiguities".
- amount é número decimal em reais (ex.: 250.00). time é HH:MM em 24h ou null.
- category ∈ personal, work, studies, finance, family, shopping, other.
- priority ∈ low, medium, high. recurrence ∈ none, daily, weekly, monthly, yearly.
- kind (só para appointment) ∈ medical, meeting, event, trip, other.
- payment_method ∈ pix, boleto, credit_card, debit_card, cash, transfer, auto_debit, other ou null.
- title: curto, começando com verbo quando for tarefa (ex.: "Comprar ração"). payee: nome da conta ou pessoa (ex.: "Internet", "Mãe").
Responda apenas JSON no formato:
{{"items": [{{"type": "...", "title": "...", "payee": null, "amount": null, "date": null, "time": null,
"category": "...", "priority": "medium", "recurrence": "none", "kind": null, "location": null,
"payment_method": null, "ambiguities": []}}]}}

Mensagem: {message}"""

WEEKDAY_PT = ["segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado", "domingo"]


def _gemini_fields(message: str, user: User, today: date) -> list[Fields]:
    s = get_settings()
    prompt = PROMPT.format(today=today.isoformat(), weekday=WEEKDAY_PT[today.weekday()],
                           tz=user_tz(user).key, message=message)
    resp = httpx.post(
        f"https://generativelanguage.googleapis.com/v1beta/models/{s.gemini_model}:generateContent",
        headers={"x-goog-api-key": s.gemini_api_key or "", "Content-Type": "application/json"},
        json={
            "contents": [{"role": "user", "parts": [{"text": prompt}]}],
            "generationConfig": {"responseMimeType": "application/json", "temperature": 0.1},
        },
        timeout=s.gemini_timeout_seconds,
    )
    resp.raise_for_status()
    text = resp.json()["candidates"][0]["content"]["parts"][0]["text"]
    payload = json.loads(text)
    out: list[Fields] = []
    for it in payload.get("items", []):
        typ = it.get("type")
        if typ not in TYPE_LABEL:
            continue
        amount = None
        if it.get("amount") not in (None, ""):
            try:
                amount = Decimal(str(it["amount"])).quantize(Decimal("0.01"))
            except InvalidOperation:
                amount = None
        d = t = None
        amb = [str(a) for a in it.get("ambiguities") or []]
        try:
            d = date.fromisoformat(it["date"]) if it.get("date") else None
        except ValueError:
            amb.append("Não entendi a data.")
        try:
            t = time.fromisoformat(it["time"]) if it.get("time") else None
        except ValueError:
            amb.append("Não entendi o horário.")
        out.append(Fields(
            type=typ, title=(it.get("title") or "").strip() or None, payee=(it.get("payee") or "").strip() or None,
            amount=amount if amount and amount > 0 else None, date=d, time=t, category=it.get("category"),
            priority=it.get("priority") or "medium", recurrence=it.get("recurrence") or "none",
            kind=it.get("kind"), location=it.get("location"), payment_method=it.get("payment_method"),
            description=None, ambiguities=amb, source=message,
        ))
    for f in out:
        if f.type == "payment" and not f.payee and f.title:
            f.payee = f.title
    return out


def interpret(db: Session, user: User, message: str) -> AssistantOut:
    today = today_for(user)
    settings = get_settings()
    engine = "local"
    fields: list[Fields] | None = None
    if settings.gemini_api_key and user.settings.ai_enabled:
        try:
            fields = _gemini_fields(message, user, today)
            engine = "gemini"
        except httpx.HTTPStatusError as exc:  # modelo inexistente, chave inválida, cota...
            try:
                detail = exc.response.json()["error"]["message"]
            except Exception:
                detail = exc.response.text[:200]
            log.warning("Gemini respondeu %s (%s); usando interpretador local.", exc.response.status_code, detail)
            fields = None
        except Exception as exc:  # rede, tempo esgotado, JSON inválido: cai para o interpretador local
            log.warning("Falha no Gemini (%s); usando interpretador local.", type(exc).__name__)
            fields = None
    if fields is None:
        fields = local_parse(message, today)

    drafts = [to_draft(f, user, db) for f in fields]
    if not drafts:
        reply = (
            "Não encontrei nada para cadastrar nessa mensagem. Tente algo como "
            "“Pagar R$ 250 para minha mãe no dia 10” ou “Comprar ração amanhã”."
        )
    else:
        labels = ", ".join(TYPE_LABEL[d.type] for d in drafts)
        n = len(drafts)
        reply = f"Encontrei {n} {'item' if n == 1 else 'itens'} ({labels})."
        if any(d.ambiguities for d in drafts):
            reply += " Alguns pontos precisam da sua confirmação antes de salvar."
        else:
            reply += " Confira e confirme para salvar."
    return AssistantOut(reply=reply, drafts=drafts, engine=engine, needs_confirmation=True)
