from datetime import date, date as _Date, datetime
from decimal import Decimal
from typing import Annotated, Literal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import (
    AwareDatetime,
    BaseModel,
    ConfigDict,
    EmailStr,
    Field,
    StringConstraints,
    field_validator,
    model_validator,
)

from .models import (
    AppointmentKind,
    Category,
    ItemStatus,
    PaymentMethod,
    PaymentStatus,
    Priority,
    Recurrence,
)

Title = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
OptText = Annotated[str | None, StringConstraints(strip_whitespace=True, max_length=4000)]
Money = Annotated[Decimal, Field(gt=0, max_digits=12, decimal_places=2)]


class ORMModel(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# ---------- Auth ----------


class RegisterIn(BaseModel):
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
    email: EmailStr
    password: Annotated[str, StringConstraints(min_length=8, max_length=128)]
    timezone: str | None = None


class LoginIn(BaseModel):
    email: EmailStr
    password: str


class PasswordChangeIn(BaseModel):
    current_password: str
    new_password: Annotated[str, StringConstraints(min_length=8, max_length=128)]


class TokenOut(BaseModel):
    access_token: str
    token_type: Literal["bearer"] = "bearer"


class UserOut(ORMModel):
    id: int
    name: str
    email: str


# ---------- Settings ----------


def _validate_tz(v: str) -> str:
    try:
        ZoneInfo(v)
    except (ZoneInfoNotFoundError, ValueError) as exc:
        raise ValueError("Fuso horário inválido") from exc
    return v


class SettingsOut(ORMModel):
    timezone: str
    payment_lead_days: int
    task_lead_hours: int
    appointment_lead_minutes: int
    reminder_lead_minutes: int
    browser_notifications: bool
    ai_enabled: bool
    ai_provider: Literal["gemini", "local"] = "local"


class SettingsUpdate(BaseModel):
    timezone: str | None = None
    payment_lead_days: int | None = Field(None, ge=0, le=60)
    task_lead_hours: int | None = Field(None, ge=0, le=24 * 30)
    appointment_lead_minutes: int | None = Field(None, ge=0, le=60 * 24 * 14)
    reminder_lead_minutes: int | None = Field(None, ge=0, le=60 * 24 * 14)
    browser_notifications: bool | None = None
    ai_enabled: bool | None = None

    @field_validator("timezone")
    @classmethod
    def _check_tz(cls, v: str | None) -> str | None:
        return _validate_tz(v) if v is not None else v


# ---------- Reminders ----------


class ReminderBase(BaseModel):
    title: Title
    description: OptText = None
    category: Category = Category.personal
    remind_at: AwareDatetime
    priority: Priority = Priority.medium
    recurrence: Recurrence = Recurrence.none


class ReminderCreate(ReminderBase):
    pass


class ReminderUpdate(BaseModel):
    title: Title | None = None
    description: OptText = None
    category: Category | None = None
    remind_at: AwareDatetime | None = None
    priority: Priority | None = None
    recurrence: Recurrence | None = None
    status: ItemStatus | None = None


class ReminderOut(ORMModel):
    id: int
    title: str
    description: str | None
    category: Category
    remind_at: datetime
    priority: Priority
    recurrence: Recurrence
    status: ItemStatus
    completed_at: datetime | None
    series_id: str
    overdue: bool = False
    created_at: datetime


# ---------- Tasks ----------


class TaskCreate(BaseModel):
    title: Title
    description: OptText = None
    category: Category = Category.personal
    due_at: AwareDatetime | None = None
    priority: Priority = Priority.medium
    recurrence: Recurrence = Recurrence.none

    @model_validator(mode="after")
    def _recurrence_needs_due(self):
        if self.recurrence != Recurrence.none and self.due_at is None:
            raise ValueError("Tarefas recorrentes precisam de um prazo")
        return self


class TaskUpdate(BaseModel):
    title: Title | None = None
    description: OptText = None
    category: Category | None = None
    due_at: AwareDatetime | None = None
    priority: Priority | None = None
    recurrence: Recurrence | None = None
    status: ItemStatus | None = None


class TaskOut(ORMModel):
    id: int
    title: str
    description: str | None
    category: Category
    due_at: datetime | None
    priority: Priority
    recurrence: Recurrence
    status: ItemStatus
    completed_at: datetime | None
    series_id: str
    overdue: bool = False
    created_at: datetime


# ---------- Payments ----------


class PaymentCreate(BaseModel):
    payee: Title
    amount: Money
    due_date: date
    description: OptText = None
    payment_method: PaymentMethod | None = None
    recurrence: Recurrence = Recurrence.none


class PaymentUpdate(BaseModel):
    payee: Title | None = None
    amount: Money | None = None
    due_date: date | None = None
    description: OptText = None
    payment_method: PaymentMethod | None = None
    recurrence: Recurrence | None = None


class PaymentOut(ORMModel):
    id: int
    payee: str
    amount: Decimal
    due_date: date
    description: str | None
    payment_method: PaymentMethod | None
    recurrence: Recurrence
    status: PaymentStatus
    paid_at: datetime | None
    series_id: str
    purchase_id: int | None = None
    installment_number: int | None = None
    overdue: bool = False
    created_at: datetime


class PaymentSummary(BaseModel):
    pending_total: Decimal
    overdue_total: Decimal
    overdue_count: int
    paid_this_month_total: Decimal
    due_next_30_days_total: Decimal


# ---------- Compras parceladas ----------

PurchaseTitle = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=180)]
Responsible = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
InstallmentCount = Annotated[int, Field(ge=1, le=120)]


class PurchaseCreate(BaseModel):
    title: PurchaseTitle
    total: Money
    purchase_date: date
    first_due_date: date
    installments_count: InstallmentCount
    responsible: Responsible
    payment_method: PaymentMethod
    description: OptText = None
    # Para cadastrar uma compra em andamento: as primeiras N parcelas já entram como pagas.
    paid_installments: int = Field(0, ge=0)

    @model_validator(mode="after")
    def _paid_within_count(self):
        if self.paid_installments > self.installments_count:
            raise ValueError("Há mais parcelas pagas do que parcelas na compra")
        return self


class PurchaseUpdate(BaseModel):
    title: PurchaseTitle | None = None
    total: Money | None = None
    purchase_date: date | None = None
    first_due_date: date | None = None
    installments_count: InstallmentCount | None = None
    responsible: Responsible | None = None
    payment_method: PaymentMethod | None = None
    description: OptText = None


class InstallmentOut(BaseModel):
    id: int
    number: int
    amount: Decimal
    due_date: date
    status: Literal["paid", "pending", "overdue"]
    paid_at: datetime | None


class PurchaseOut(BaseModel):
    id: int
    title: str
    total: Decimal
    purchase_date: date
    first_due_date: date
    installments_count: int
    responsible: str
    payment_method: PaymentMethod
    description: str | None
    paid_count: int
    overdue_count: int
    paid_total: Decimal
    remaining_total: Decimal
    installments: list[InstallmentOut]
    created_at: datetime


class PurchaseSummary(BaseModel):
    purchases_count: int
    active_count: int
    purchases_total: Decimal
    committed_total: Decimal
    pending_count: int
    overdue_count: int
    overdue_total: Decimal
    paid_count: int
    paid_total: Decimal
    next_due_date: date | None
    next_due_total: Decimal


# ---------- Appointments ----------


class AppointmentCreate(BaseModel):
    title: Title
    kind: AppointmentKind = AppointmentKind.other
    starts_at: AwareDatetime
    ends_at: AwareDatetime | None = None
    location: Annotated[str | None, StringConstraints(strip_whitespace=True, max_length=255)] = None
    description: OptText = None

    @model_validator(mode="after")
    def _end_after_start(self):
        if self.ends_at is not None and self.ends_at < self.starts_at:
            raise ValueError("O término deve ser depois do início")
        return self


class AppointmentUpdate(BaseModel):
    title: Title | None = None
    kind: AppointmentKind | None = None
    starts_at: AwareDatetime | None = None
    ends_at: AwareDatetime | None = None
    location: Annotated[str | None, StringConstraints(strip_whitespace=True, max_length=255)] = None
    description: OptText = None


class AppointmentOut(ORMModel):
    id: int
    title: str
    kind: AppointmentKind
    starts_at: datetime
    ends_at: datetime | None
    location: str | None
    description: str | None
    past: bool = False
    created_at: datetime


# ---------- Dashboard / agenda / notificações ----------

EntityType = Literal["reminder", "task", "payment", "appointment"]


class AgendaItem(BaseModel):
    """Representação unificada de qualquer item, usada no dashboard, calendário e busca."""

    type: EntityType
    id: int
    title: str
    subtitle: str | None = None
    when: datetime | None = None
    date: _Date | None = None
    all_day: bool = False
    priority: Priority | None = None
    overdue: bool = False
    done: bool = False
    amount: Decimal | None = None
    purchase_id: int | None = None


class SphereState(BaseModel):
    state: Literal["normal", "attention", "critical"]
    reasons: list[str]


class DashboardCounts(BaseModel):
    pending_tasks: int
    upcoming_payments: int
    upcoming_appointments: int
    important_reminders: int
    overdue: int


class DashboardOut(BaseModel):
    sphere: SphereState
    counts: DashboardCounts
    upcoming_payments_total: Decimal
    dont_forget: list[AgendaItem]
    next_payments: list[AgendaItem]
    next_appointments: list[AgendaItem]
    open_tasks: list[AgendaItem]
    today: date


class NotificationOut(BaseModel):
    key: str
    level: Literal["upcoming", "overdue"]
    type: EntityType
    id: int
    title: str
    message: str
    when: datetime | None = None
    purchase_id: int | None = None


class DismissIn(BaseModel):
    key: Annotated[str, StringConstraints(min_length=1, max_length=120)]


class ActivityOut(ORMModel):
    id: int
    entity_type: str
    entity_id: int | None
    action: str
    summary: str
    created_at: datetime


# ---------- Assistente ----------


class AssistantIn(BaseModel):
    message: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2000)]


class Draft(BaseModel):
    """Sugestão extraída de uma mensagem. Nunca é salva sem confirmação do usuário."""

    type: EntityType
    data: dict
    ambiguities: list[str] = []
    duplicate_of: int | None = None
    source: str


class AssistantOut(BaseModel):
    reply: str
    drafts: list[Draft]
    engine: Literal["gemini", "local"]
    needs_confirmation: bool


# ---------- Notificações push ----------

# Só aceitamos endereços dos serviços de push dos navegadores: o servidor faz requisições para
# essa URL, então uma URL qualquer permitiria usá-lo para acessar outros sites (SSRF).
PUSH_HOSTS = ("fcm.googleapis.com", "push.services.mozilla.com", "push.apple.com", "notify.windows.com")


class PushKeys(BaseModel):
    p256dh: Annotated[str, StringConstraints(min_length=1, max_length=255)]
    auth: Annotated[str, StringConstraints(min_length=1, max_length=255)]


class PushSubscriptionIn(BaseModel):
    endpoint: Annotated[str, StringConstraints(max_length=2048)]
    keys: PushKeys

    @field_validator("endpoint")
    @classmethod
    def _known_push_service(cls, v: str) -> str:
        from urllib.parse import urlparse

        url = urlparse(v)
        host = (url.hostname or "").lower()
        if url.scheme != "https" or not any(host == h or host.endswith("." + h) for h in PUSH_HOSTS):
            raise ValueError("Endereço de notificação não reconhecido")
        return v


class PushEndpointIn(BaseModel):
    endpoint: Annotated[str, StringConstraints(max_length=2048)]


class PushKeyOut(BaseModel):
    public_key: str


class PushTestOut(BaseModel):
    sent: int
    failed: int
    removed: int


class DispatchOut(BaseModel):
    users: int
    notifications: int
    sent: int
    failed: int
    removed: int
