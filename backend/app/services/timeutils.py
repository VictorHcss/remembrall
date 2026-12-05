from datetime import date, datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo

from ..config import get_settings
from ..models import User


def user_tz(user: User) -> ZoneInfo:
    name = user.settings.timezone if user.settings else get_settings().default_timezone
    return ZoneInfo(name)


def now_utc() -> datetime:
    return datetime.now(timezone.utc)


def today_for(user: User, now: datetime | None = None) -> date:
    return (now or now_utc()).astimezone(user_tz(user)).date()


def local_day_start(day: date, tz: ZoneInfo) -> datetime:
    """Início do dia (00:00 local) convertido para UTC."""
    return datetime.combine(day, time.min, tzinfo=tz).astimezone(timezone.utc)


def local_range(start: date, end: date, tz: ZoneInfo) -> tuple[datetime, datetime]:
    """Intervalo [start 00:00, end+1 00:00) em UTC."""
    return local_day_start(start, tz), local_day_start(end + timedelta(days=1), tz)


def trim_minute(dt: datetime) -> datetime:
    return dt.replace(second=0, microsecond=0)
