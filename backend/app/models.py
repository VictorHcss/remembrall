import enum
import uuid
from datetime import date, datetime, timezone
from decimal import Decimal

from sqlalchemy import (
    Boolean,
    Date,
    Enum as SAEnum,
    ForeignKey,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .database import Base, UTCDateTime


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def new_series_id() -> str:
    return str(uuid.uuid4())


class Category(str, enum.Enum):
    personal = "personal"
    work = "work"
    studies = "studies"
    finance = "finance"
    family = "family"
    shopping = "shopping"
    other = "other"


class Priority(str, enum.Enum):
    low = "low"
    medium = "medium"
    high = "high"


class Recurrence(str, enum.Enum):
    none = "none"
    daily = "daily"
    weekly = "weekly"
    monthly = "monthly"
    yearly = "yearly"


class ItemStatus(str, enum.Enum):
    pending = "pending"
    done = "done"


class PaymentStatus(str, enum.Enum):
    pending = "pending"
    paid = "paid"


class PaymentMethod(str, enum.Enum):
    pix = "pix"
    boleto = "boleto"
    credit_card = "credit_card"
    debit_card = "debit_card"
    cash = "cash"
    transfer = "transfer"
    auto_debit = "auto_debit"
    other = "other"


class AppointmentKind(str, enum.Enum):
    medical = "medical"
    meeting = "meeting"
    event = "event"
    trip = "trip"
    other = "other"


def enum_col(e: type[enum.Enum]) -> SAEnum:
    return SAEnum(
        e,
        native_enum=False,
        length=20,
        validate_strings=True,
        values_callable=lambda members: [m.value for m in members],
    )


class TimestampMixin:
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow, onupdate=utcnow)


class User(TimestampMixin, Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(120))
    password_hash: Mapped[str] = mapped_column(String(255))

    settings: Mapped["UserSettings"] = relationship(
        back_populates="user", uselist=False, cascade="all, delete-orphan", lazy="joined"
    )


class UserSettings(Base):
    __tablename__ = "user_settings"

    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    timezone: Mapped[str] = mapped_column(String(64), default="America/Sao_Paulo")
    # Antecedência com que o usuário quer ser lembrado de cada tipo de item.
    payment_lead_days: Mapped[int] = mapped_column(Integer, default=3)
    task_lead_hours: Mapped[int] = mapped_column(Integer, default=24)
    appointment_lead_minutes: Mapped[int] = mapped_column(Integer, default=120)
    reminder_lead_minutes: Mapped[int] = mapped_column(Integer, default=30)
    browser_notifications: Mapped[bool] = mapped_column(Boolean, default=True)
    ai_enabled: Mapped[bool] = mapped_column(Boolean, default=True)

    user: Mapped[User] = relationship(back_populates="settings")


class Reminder(TimestampMixin, Base):
    __tablename__ = "reminders"
    __table_args__ = (UniqueConstraint("user_id", "series_id", "remind_at", name="uq_reminder_occurrence"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(200))
    description: Mapped[str | None] = mapped_column(Text)
    category: Mapped[Category] = mapped_column(enum_col(Category), default=Category.personal)
    remind_at: Mapped[datetime] = mapped_column(UTCDateTime, index=True)
    priority: Mapped[Priority] = mapped_column(enum_col(Priority), default=Priority.medium)
    recurrence: Mapped[Recurrence] = mapped_column(enum_col(Recurrence), default=Recurrence.none)
    anchor_day: Mapped[int | None] = mapped_column(Integer)
    status: Mapped[ItemStatus] = mapped_column(enum_col(ItemStatus), default=ItemStatus.pending)
    completed_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    series_id: Mapped[str] = mapped_column(String(36), default=new_series_id, index=True)


class Task(TimestampMixin, Base):
    __tablename__ = "tasks"
    __table_args__ = (UniqueConstraint("user_id", "series_id", "due_at", name="uq_task_occurrence"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(200))
    description: Mapped[str | None] = mapped_column(Text)
    category: Mapped[Category] = mapped_column(enum_col(Category), default=Category.personal)
    due_at: Mapped[datetime | None] = mapped_column(UTCDateTime, index=True)
    priority: Mapped[Priority] = mapped_column(enum_col(Priority), default=Priority.medium)
    recurrence: Mapped[Recurrence] = mapped_column(enum_col(Recurrence), default=Recurrence.none)
    anchor_day: Mapped[int | None] = mapped_column(Integer)
    status: Mapped[ItemStatus] = mapped_column(enum_col(ItemStatus), default=ItemStatus.pending)
    completed_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    series_id: Mapped[str] = mapped_column(String(36), default=new_series_id, index=True)


class Purchase(TimestampMixin, Base):
    """Compra parcelada. Cada parcela é um Payment, então aparece no sino, no push e no calendário."""

    __tablename__ = "purchases"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(180))
    total: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    purchase_date: Mapped[date] = mapped_column(Date)
    first_due_date: Mapped[date] = mapped_column(Date)
    installments_count: Mapped[int] = mapped_column(Integer)
    responsible: Mapped[str] = mapped_column(String(120))
    payment_method: Mapped[PaymentMethod] = mapped_column(enum_col(PaymentMethod))
    description: Mapped[str | None] = mapped_column(Text)

    installments: Mapped[list["Payment"]] = relationship(
        back_populates="purchase", cascade="all, delete-orphan", order_by="Payment.installment_number"
    )


class Payment(TimestampMixin, Base):
    __tablename__ = "payments"
    __table_args__ = (UniqueConstraint("user_id", "series_id", "due_date", name="uq_payment_occurrence"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    payee: Mapped[str] = mapped_column(String(200))
    amount: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    due_date: Mapped[date] = mapped_column(Date, index=True)
    description: Mapped[str | None] = mapped_column(Text)
    payment_method: Mapped[PaymentMethod | None] = mapped_column(enum_col(PaymentMethod))
    recurrence: Mapped[Recurrence] = mapped_column(enum_col(Recurrence), default=Recurrence.none)
    anchor_day: Mapped[int | None] = mapped_column(Integer)
    status: Mapped[PaymentStatus] = mapped_column(enum_col(PaymentStatus), default=PaymentStatus.pending)
    paid_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    series_id: Mapped[str] = mapped_column(String(36), default=new_series_id, index=True)
    # Preenchidos só quando o pagamento é uma parcela de compra.
    purchase_id: Mapped[int | None] = mapped_column(
        ForeignKey("purchases.id", ondelete="CASCADE", name="fk_payments_purchase_id"), index=True
    )
    installment_number: Mapped[int | None] = mapped_column(Integer)

    purchase: Mapped[Purchase | None] = relationship(back_populates="installments")


class Appointment(TimestampMixin, Base):
    __tablename__ = "appointments"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(200))
    kind: Mapped[AppointmentKind] = mapped_column(enum_col(AppointmentKind), default=AppointmentKind.other)
    starts_at: Mapped[datetime] = mapped_column(UTCDateTime, index=True)
    ends_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    location: Mapped[str | None] = mapped_column(String(255))
    description: Mapped[str | None] = mapped_column(Text)


class ActivityLog(Base):
    """Histórico de ações do usuário (criação, conclusão, pagamento, exclusão)."""

    __tablename__ = "activity_log"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    entity_type: Mapped[str] = mapped_column(String(20))
    entity_id: Mapped[int | None] = mapped_column(Integer)
    action: Mapped[str] = mapped_column(String(20))
    summary: Mapped[str] = mapped_column(String(300))
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow, index=True)


class PushSubscription(Base):
    """Um aparelho (navegador ou app instalado) que aceitou receber notificações push."""

    __tablename__ = "push_subscriptions"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    # URL do serviço de push do navegador (Google, Apple, Mozilla...). Identifica o aparelho.
    endpoint: Mapped[str] = mapped_column(Text, unique=True)
    p256dh: Mapped[str] = mapped_column(String(255))
    auth: Mapped[str] = mapped_column(String(255))
    user_agent: Mapped[str | None] = mapped_column(String(255))
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    last_success_at: Mapped[datetime | None] = mapped_column(UTCDateTime)


class NotificationDelivery(Base):
    """Avisos já enviados por push, para cada aviso chegar uma única vez."""

    __tablename__ = "notification_deliveries"
    __table_args__ = (UniqueConstraint("user_id", "key", name="uq_delivery"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    key: Mapped[str] = mapped_column(String(120))
    sent_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow, index=True)


class NotificationDismissal(Base):
    __tablename__ = "notification_dismissals"
    __table_args__ = (UniqueConstraint("user_id", "key", name="uq_dismissal"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    key: Mapped[str] = mapped_column(String(120))
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
