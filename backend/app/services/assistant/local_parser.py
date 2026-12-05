"""Interpretador local de linguagem natural (português do Brasil).

Funciona sem nenhum serviço externo. Divide a mensagem em pedidos, extrai valores,
datas, horários e recorrência, e classifica cada pedido como pagamento, tarefa,
lembrete ou compromisso. Tudo o que for incerto vira uma "ambiguidade" que o usuário
precisa revisar antes de salvar.
"""

from __future__ import annotations

import re
import unicodedata
from calendar import monthrange
from dataclasses import dataclass, field
from datetime import date, time, timedelta
from decimal import Decimal, InvalidOperation

from ..recurrence import add_months

MONTHS = {
    "janeiro": 1, "fevereiro": 2, "marco": 3, "abril": 4, "maio": 5, "junho": 6, "julho": 7,
    "agosto": 8, "setembro": 9, "outubro": 10, "novembro": 11, "dezembro": 12,
}
MONTH_NAMES_PT = [
    "", "janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto",
    "setembro", "outubro", "novembro", "dezembro",
]
WEEKDAYS = {"segunda": 0, "terca": 1, "quarta": 2, "quinta": 3, "sexta": 4, "sabado": 5, "domingo": 6}
MONTH_RE = "|".join(MONTHS)

ACTION_VERBS = (
    "pagar|quitar|transferir|depositar|comprar|ligar|telefonar|entregar|estudar|resolver|fazer|enviar|"
    "mandar|levar|buscar|pegar|renovar|limpar|arrumar|marcar|agendar|remarcar|desmarcar|consertar|ir|"
    "visitar|lembrar|devolver|cancelar|reservar|tomar|revisar|ler|escrever|preparar|trocar|lavar|regar|"
    "alimentar|sacar|cobrar|retirar|responder|assinar|imprimir|organizar|tirar|passar|levar|terminar|"
    "finalizar|pedir|contratar|declarar|agendar"
)
MODALS = (
    r"(?:(?:eu\s+)?(?:tambem\s+)?(?:preciso|precisarei|precisamos|tenho\s+que|tenho\s+de|temos\s+que|devo|vou|"
    r"irei|quero|nao\s+posso\s+esquecer\s+de|nao\s+esquecer\s+de|nao\s+esqueca\s+de|me\s+lembre\s+de|"
    r"me\s+lembra\s+de|me\s+lembrar\s+de|lembre-me\s+de|lembrar\s+de|lembrete\s*:?|tambem|ainda)\s+)"
)

SENTENCE_SPLIT = re.compile(r"(?:\.(?=\s|$)|[;!?\n])+")
CLAUSE_SPLIT = re.compile(
    rf"(?:,\s*|\s+)(?:e|,)\s+(?={MODALS}*(?:{ACTION_VERBS})\b)|,\s+(?={MODALS}*(?:{ACTION_VERBS})\b)"
)
LEAD_RE = re.compile(rf"^\s*{MODALS}+")

AMOUNT_RES = [
    re.compile(r"(?:\bde\s+)?r\$\s*(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)"),
    re.compile(r"(?:\bde\s+)?\b(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)\s*(?:reais|real|contos?|pilas?)\b"),
]

RECURRENCE_RES = [
    (re.compile(r"\b(?:todo\s+(?:santo\s+)?dia|diariamente|todos\s+os\s+dias)\b(?!\s+\d)"), "daily"),
    (re.compile(r"\b(?:toda\s+semana|todas\s+as\s+semanas|semanalmente|semanal)\b"), "weekly"),
    (re.compile(r"\b(?:todo\s+mes|todos\s+os\s+meses|mensalmente|mensal)\b"), "monthly"),
    (re.compile(r"\b(?:todo\s+ano|todos\s+os\s+anos|anualmente|anual)\b"), "yearly"),
]
# "todo dia 10" = mensal no dia 10
MONTHLY_DAY_RE = re.compile(r"\btodo\s+dia\s+(\d{1,2})\b")
WEEKLY_DAY_RE = re.compile(r"\btod[ao]s?\s+(?:as\s+|os\s+)?(segunda|terca|quarta|quinta|sexta|sabado|domingo)s?(?:-feiras?|\s+feiras?)?\b")

PRIORITY_HIGH = re.compile(r"\b(?:urgente|importante|prioridade\s+alta|sem\s+falta|nao\s+posso\s+esquecer|muito\s+importante)\b")
PRIORITY_LOW = re.compile(r"\b(?:quando\s+der|sem\s+pressa|se\s+der|quando\s+puder|prioridade\s+baixa)\b")

PAYMENT_RE = re.compile(r"\b(?:pagar|quitar|transferir|depositar|pix)\b")
BILL_RE = re.compile(r"\b(?:boleto|fatura|conta|aluguel|mensalidade|parcela|condominio|iptu|ipva)\b")
SCHEDULE_TASK_RE = re.compile(r"^\s*(?:marcar|agendar|remarcar|desmarcar|cancelar)\b")
REMINDER_RE = re.compile(r"\b(?:lembrar|lembre|lembra|lembrete|nao\s+esquecer|nao\s+esqueca|nao\s+posso\s+esquecer)\b")
APPOINTMENT_KINDS = [
    ("medical", re.compile(r"\b(?:consulta|dentista|medic[oa]|exame|terapia|fisioterapia|psicolog[oa]|vacina)\b")),
    ("meeting", re.compile(r"\b(?:reuniao|entrevista|call|audiencia|one\s+on\s+one)\b")),
    ("trip", re.compile(r"\b(?:viagem|viajar|voo|embarque)\b")),
    ("event", re.compile(r"\b(?:aniversario|festa|casamento|evento|show|palestra|formatura|jantar\s+com|almoco\s+com|encontro)\b")),
]
CATEGORY_RULES = [
    ("shopping", re.compile(r"\b(?:comprar|compras|mercado|supermercado|feira|racao|farmacia|padaria|loja)\b")),
    ("studies", re.compile(r"\b(?:estudar|prova|curso|faculdade|aula|tcc|materia|vestibular|enem|livro|ler)\b")),
    ("work", re.compile(r"\b(?:trabalho|reuniao|cliente|relatorio|chefe|projeto|escritorio|apresentacao|e-?mail)\b")),
    ("family", re.compile(r"\b(?:mae|pai|filh[oa]s?|familia|avo|vovo|irma|irmao|esposa|marido|ti[oa]|sogr[oa]|crianc[ao]s?|escola)\b")),
    ("finance", re.compile(r"\b(?:banco|imposto|declaracao|boleto|fatura|conta|pagar|sacar|cobrar|investir|cartao)\b")),
]
METHOD_RULES = [
    ("pix", re.compile(r"\b(?:via|no|pelo|por|com|de)\s+pix\b|^\s*pix\b|\bfazer\s+(?:um\s+)?pix\b")),
    ("boleto", re.compile(r"\bboleto\b")),
    ("credit_card", re.compile(r"\b(?:no|com\s+o?|pelo)\s+cartao(?:\s+de\s+credito)?\b|\bno\s+credito\b")),
    ("debit_card", re.compile(r"\bno\s+debito\b|\bcartao\s+de\s+debito\b")),
    ("cash", re.compile(r"\b(?:em|no)\s+dinheiro\b|\bem\s+especie\b")),
    ("transfer", re.compile(r"\b(?:transferencia|ted|doc)\b|\btransferir\b")),
    ("auto_debit", re.compile(r"\bdebito\s+automatico\b")),
]
EDGE_WORDS = {
    "de", "do", "da", "dos", "das", "no", "na", "nos", "nas", "em", "para", "pra", "pro", "a", "o", "as", "os",
    "e", "ate", "às", "às", "à", "ao", "que", "com", "um", "uma", "-", "–", ",",
}


@dataclass
class Fields:
    """Resultado intermediário, comum ao interpretador local e ao Gemini."""

    type: str
    title: str | None = None
    payee: str | None = None
    amount: Decimal | None = None
    date: date | None = None
    time: time | None = None
    category: str | None = None
    priority: str = "medium"
    recurrence: str = "none"
    kind: str | None = None
    location: str | None = None
    payment_method: str | None = None
    description: str | None = None
    ambiguities: list[str] = field(default_factory=list)
    source: str = ""


def fold(text: str) -> str:
    """Remove acentos e põe em minúsculas, preservando o tamanho (índices alinhados)."""
    out = []
    for ch in text:
        stripped = "".join(c for c in unicodedata.normalize("NFD", ch) if not unicodedata.combining(c)) or ch
        out.append((stripped[0].lower() or stripped[0])[0])
    return "".join(out)


class Clause:
    """Um pedido individual. `work` é a versão normalizada, onde trechos já interpretados são mascarados."""

    def __init__(self, original: str):
        self.original = original
        self.work = fold(original)
        assert len(self.work) == len(self.original)

    def take(self, m: re.Match, group: int = 0) -> None:
        a, b = m.span(group)
        self.work = self.work[:a] + " " * (b - a) + self.work[b:]

    def remaining(self) -> str:
        """Texto original sem os trechos mascarados."""
        return "".join(o if w != " " or o.isspace() else " " for o, w in zip(self.original, self.work))


def parse_amount(raw: str) -> Decimal | None:
    s = raw.strip()
    if "," in s:
        s = s.replace(".", "").replace(",", ".")
    elif re.fullmatch(r"\d{1,3}(?:\.\d{3})+", s):
        s = s.replace(".", "")
    try:
        value = Decimal(s).quantize(Decimal("0.01"))
    except InvalidOperation:
        return None
    return value if value > 0 else None


def split_clauses(message: str) -> list[str]:
    message = unicodedata.normalize("NFC", message)
    folded = fold(message)
    parts: list[str] = []
    pos = 0
    for m in SENTENCE_SPLIT.finditer(folded):
        parts.append(message[pos:m.start()])
        pos = m.end()
    parts.append(message[pos:])
    clauses: list[str] = []
    for part in parts:
        f = fold(part)
        start = 0
        for m in CLAUSE_SPLIT.finditer(f):
            clauses.append(part[start:m.start()])
            start = m.end()
        clauses.append(part[start:])
    return [c.strip(" ,") for c in clauses if c.strip(" ,")]


# ---------- Datas e horários ----------


def _next_weekday(today: date, wd: int) -> date:
    delta = (wd - today.weekday()) % 7
    return today + timedelta(days=delta or 7)


def extract_date(c: Clause, today: date, amb: list[str]) -> date | None:
    w = c.work

    m = re.search(r"\b(?:no\s+|na\s+|em\s+|para\s+|ate\s+)?(?:o\s+)?depois\s+de\s+amanha\b", w)
    if m:
        c.take(m)
        return today + timedelta(days=2)
    m = re.search(r"\b(?:para\s+|ate\s+)?amanha\b", w)
    if m:
        c.take(m)
        return today + timedelta(days=1)
    m = re.search(r"\b(?:para\s+|ate\s+)?hoje\b", w)
    if m:
        c.take(m)
        return today

    m = re.search(r"\b(?:no\s+dia\s+|dia\s+|em\s+|ate\s+)?(\d{1,2})/(\d{1,2})(?:/(\d{2,4}))?\b", w)
    if m:
        c.take(m)
        d, mo = int(m.group(1)), int(m.group(2))
        year = int(m.group(3)) if m.group(3) else today.year
        if year < 100:
            year += 2000
        try:
            result = date(year, mo, d)
        except ValueError:
            amb.append(f"A data {m.group(0).strip()} não é válida.")
            return None
        if not m.group(3) and result < today:
            result = result.replace(year=today.year + 1)
            amb.append(f"Considerei {result.strftime('%d/%m/%Y')} (próximo ano). Confirme a data.")
        return result

    m = re.search(
        rf"\b(?:(?:no|ate\s+o|para\s+o|ate)\s+)?(?:dia\s+)?(\d{{1,2}})\s+de\s+({MONTH_RE})(?:\s+de\s+(\d{{4}}))?\b", w
    )
    if m:
        c.take(m)
        d, mo = int(m.group(1)), MONTHS[m.group(2)]
        year = int(m.group(3)) if m.group(3) else today.year
        try:
            result = date(year, mo, d)
        except ValueError:
            amb.append(f"A data {m.group(0).strip()} não é válida.")
            return None
        if not m.group(3) and result < today:
            result = result.replace(year=today.year + 1)
        return result

    m = re.search(
        r"\b(?:(?:no|ate\s+o|para\s+o|ate)\s+)?dia\s+(\d{1,2})"
        r"(?P<next>\s+do\s+(?:mes\s+que\s+vem|proximo\s+mes))?\b",
        w,
    )
    if m:
        c.take(m)
        d = int(m.group(1))
        if not 1 <= d <= 31:
            amb.append(f"O dia {d} não é válido.")
            return None
        if m.group("next"):
            base = add_months(today.replace(day=1), 1)
        elif d >= today.day:
            base = today.replace(day=1)
        else:
            base = add_months(today.replace(day=1), 1)
        last = monthrange(base.year, base.month)[1]
        result = base.replace(day=min(d, last))
        if d > last:
            amb.append(f"{MONTH_NAMES_PT[base.month].capitalize()} não tem dia {d}; usei o dia {last}.")
        elif not m.group("next") and d < today.day:
            amb.append(f"Considerei dia {d} de {MONTH_NAMES_PT[base.month]}, já que o dia {d} deste mês já passou.")
        return result

    m = re.search(
        r"\b(?:(?:na|no|nesta|neste|esta|este|ate|para)\s+)?(?:(?:a|o)\s+)?(?P<prox>proxim[ao]\s+)?"
        r"(?P<wd>segunda|terca|quarta|quinta|sexta|sabado|domingo)(?:-feira|\s+feira)?\b"
        r"(?P<after>\s+que\s+vem)?",
        w,
    )
    if m:
        c.take(m)
        wd = WEEKDAYS[m.group("wd")]
        result = _next_weekday(today, wd)
        if wd == today.weekday():
            amb.append(f"Hoje já é {m.group('wd')}; considerei a da próxima semana ({result.strftime('%d/%m')}).")
        return result

    m = re.search(r"\b(?:daqui\s+a|em|dentro\s+de)\s+(\d{1,3})\s+(dias?|semanas?|mes|meses)\b", w)
    if m:
        c.take(m)
        n, unit = int(m.group(1)), m.group(2)
        if unit.startswith("dia"):
            return today + timedelta(days=n)
        if unit.startswith("semana"):
            return today + timedelta(weeks=n)
        return add_months(today, n)

    m = re.search(r"\b(?:na\s+)?(?:semana\s+que\s+vem|proxima\s+semana)\b", w)
    if m:
        c.take(m)
        amb.append("Você disse “semana que vem”, sem o dia exato. Confirme a data.")
        return today + timedelta(days=7)
    m = re.search(r"\b(?:no\s+)?(?:mes\s+que\s+vem|proximo\s+mes)\b", w)
    if m:
        c.take(m)
        amb.append("Você disse “mês que vem”, sem o dia exato. Confirme a data.")
        return add_months(today, 1)
    m = re.search(r"\b(?:no\s+|neste\s+|nesse\s+)?fim\s+de\s+semana\b", w)
    if m:
        c.take(m)
        amb.append("Considerei o próximo sábado para “fim de semana”.")
        return _next_weekday(today, 5) if today.weekday() != 5 else today
    return None


def extract_time(c: Clause, amb: list[str]) -> time | None:
    w = c.work
    m = re.search(r"\b(?:ao\s+|as\s+|a\s+)?meio[\s-]dia\b", w)
    if m:
        c.take(m)
        return time(12, 0)
    m = re.search(r"\b(?:a\s+)?meia[\s-]noite\b", w)
    if m:
        c.take(m)
        return time(0, 0)

    period_re = r"(?:\s+(?P<period>da\s+manha|da\s+tarde|da\s+noite|da\s+madrugada))?"
    patterns = [
        rf"\b(?:as|a\s+partir\s+das|ate\s+as|pelas|por\s+volta\s+das)?\s*(?P<h>\d{{1,2}}):(?P<m>\d{{2}})\b(?:\s*h(?:oras?|rs?)?\b)?{period_re}",
        rf"\b(?:as|a\s+partir\s+das|ate\s+as|pelas|por\s+volta\s+das)?\s*(?P<h>\d{{1,2}})\s*h(?P<m>\d{{2}})?(?:oras?|rs?)?\b{period_re}",
        rf"\b(?:as|a\s+partir\s+das|ate\s+as|pelas|por\s+volta\s+das)\s+(?P<h>\d{{1,2}})(?!\s*(?:/|de\s|reais|%))\b{period_re}",
    ]
    for p in patterns:
        m = re.search(p, w)
        if not m:
            continue
        h = int(m.group("h"))
        mi = int(m.group("m") or 0) if "m" in m.groupdict() else 0
        period = m.group("period")
        if period in ("da tarde", "da noite") and h < 12:
            h += 12
        if h > 23 or mi > 59:
            continue
        c.take(m)
        if period is None and 1 <= h <= 6 and p is patterns[2]:
            amb.append(f"Considerei {h:02d}:{mi:02d}. Se for à tarde/noite, ajuste o horário.")
        return time(h, mi)

    m = re.search(r"\b(?:de\s+|pela\s+|a\s+)?(manha|tarde|noite)\b", w)
    if m:
        c.take(m)
        t = {"manha": time(9, 0), "tarde": time(15, 0), "noite": time(20, 0)}[m.group(1)]
        amb.append(f"Horário aproximado ({t.strftime('%H:%M')}) para “{c.original[m.start():m.end()].strip()}”.")
        return t
    return None


def extract_recurrence(c: Clause) -> tuple[str, int | None, int | None]:
    """Retorna (regra, dia_do_mês, dia_da_semana)."""
    m = MONTHLY_DAY_RE.search(c.work)
    if m:
        c.take(m)
        return "monthly", int(m.group(1)), None
    m = WEEKLY_DAY_RE.search(c.work)
    if m:
        c.take(m)
        return "weekly", None, WEEKDAYS[m.group(1)]
    for rx, rule in RECURRENCE_RES:
        m = rx.search(c.work)
        if m:
            c.take(m)
            return rule, None, None
    return "none", None, None


# ---------- Limpeza de títulos ----------


def tidy(text: str) -> str:
    text = re.sub(r"\s+", " ", text).strip(" ,.;:-–")
    words = text.split(" ")
    while words and fold(words[0]) in EDGE_WORDS:
        words.pop(0)
    while words and fold(words[-1]) in EDGE_WORDS:
        words.pop()
    # remove preposições repetidas deixadas por remoções ("de de", "no no")
    cleaned: list[str] = []
    for wd in words:
        if cleaned and fold(cleaned[-1]) == fold(wd) and fold(wd) in EDGE_WORDS:
            continue
        cleaned.append(wd)
    return " ".join(cleaned).strip()


def capitalize(text: str) -> str:
    return text[:1].upper() + text[1:] if text else text


def _strip_lead(c: Clause) -> None:
    m = LEAD_RE.match(c.work)
    if m:
        c.take(m)


def _payee(c: Clause) -> str | None:
    rest = c.remaining()
    folded = fold(rest)
    m = re.search(r"\b(?:para|pra|pro|ao|à)\s+(?:a\s+|o\s+)?(?:minha\s+|meu\s+|nossa\s+|nosso\s+)?(.+)$", folded)
    if m and not re.match(r"\s*(?:pagar|o\s+mes|o\s+dia)", m.group(1)):
        return capitalize(tidy(rest[m.start(1):]))
    m = re.search(
        r"\b(?:pagar|quitar|transferir|depositar|fazer\s+(?:um\s+)?pix|pix)\s+(?:(?:a|o|as|os)\s+)?"
        r"(?:minha\s+|meu\s+)?(.+)$",
        folded,
    )
    if m:
        value = tidy(rest[m.start(1):])
        value = re.sub(r"^(?:a|o|as|os)\s+", "", value, flags=re.IGNORECASE)
        return capitalize(value) or None
    return None


def _category(text: str, default: str) -> str:
    for name, rx in CATEGORY_RULES:
        if rx.search(text):
            return name
    return default


def classify(folded: str, has_amount: bool) -> tuple[str, str | None]:
    if SCHEDULE_TASK_RE.search(LEAD_RE.sub("", folded)):
        return "task", None
    if PAYMENT_RE.search(folded) or (has_amount and BILL_RE.search(folded)):
        return "payment", None
    for kind, rx in APPOINTMENT_KINDS:
        if rx.search(folded):
            return "appointment", kind
    if REMINDER_RE.search(folded):
        return "reminder", None
    return "task", None


def parse_clause(text: str, today: date) -> Fields | None:
    c = Clause(text)
    folded_full = c.work
    amb: list[str] = []

    amount = None
    for rx in AMOUNT_RES:
        m = rx.search(c.work)
        if m:
            amount = parse_amount(m.group(1))
            c.take(m)
            break

    kind_type, kind = classify(folded_full, amount is not None)
    recurrence, rec_day, rec_weekday = extract_recurrence(c)
    d = extract_date(c, today, amb)
    t = extract_time(c, amb)

    if d is None and rec_day is not None:
        base = today.replace(day=1) if rec_day >= today.day else add_months(today.replace(day=1), 1)
        d = base.replace(day=min(rec_day, monthrange(base.year, base.month)[1]))
    if d is None and rec_weekday is not None:
        d = today if today.weekday() == rec_weekday else _next_weekday(today, rec_weekday)
    if d is None and recurrence in ("daily", "weekly"):
        d = today

    priority = "high" if PRIORITY_HIGH.search(folded_full) else "low" if PRIORITY_LOW.search(folded_full) else "medium"
    for rx in (PRIORITY_HIGH, PRIORITY_LOW):
        m = rx.search(c.work)
        if m:
            c.take(m)

    method = None
    if kind_type == "payment":
        for name, rx in METHOD_RULES:
            m = rx.search(c.work)
            if m:
                method = name
                if name not in ("boleto",):
                    c.take(m)
                break

    _strip_lead(c)
    f = Fields(type=kind_type, kind=kind, amount=amount, date=d, time=t, priority=priority,
               recurrence=recurrence, payment_method=method, ambiguities=amb, source=text.strip())

    if kind_type == "payment":
        f.payee = _payee(c)
        f.category = "finance"
        f.description = text.strip()
        return f

    title = tidy(c.remaining())
    title = re.sub(r"^(?:me\s+)?(?:lembrar|lembre|lembra)\s+(?:de\s+)?", "", title, flags=re.IGNORECASE)
    if not title:
        return None
    f.title = capitalize(tidy(title))
    f.category = _category(folded_full, "personal")
    return f


def parse(message: str, today: date) -> list[Fields]:
    results = []
    for clause in split_clauses(message):
        f = parse_clause(clause, today)
        if f is not None:
            results.append(f)
    return results
