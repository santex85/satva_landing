from datetime import date, datetime

from sqlalchemy import BigInteger, Boolean, Date, DateTime, Index, String
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class SiteEvent(Base):
    """Событие своей статистики. IP, User-Agent, контакты и рекламные коды сюда не попадают."""

    __tablename__ = "site_events"
    __table_args__ = (Index("ix_site_events_visitor_id", "visitor", "id"), Index("ix_site_events_at", "at"))

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    name: Mapped[str] = mapped_column(String(32), nullable=False)
    visitor: Mapped[str] = mapped_column(String(32), nullable=False)
    visit: Mapped[str] = mapped_column(String(32), nullable=False)
    host: Mapped[str] = mapped_column(String(100), nullable=False)
    path: Mapped[str] = mapped_column(String(300), nullable=False)
    referrer: Mapped[str] = mapped_column(String(253), nullable=False, default="")
    utm_source: Mapped[str] = mapped_column(String(100), nullable=False, default="")
    utm_medium: Mapped[str] = mapped_column(String(100), nullable=False, default="")
    utm_campaign: Mapped[str] = mapped_column(String(100), nullable=False, default="")
    utm_content: Mapped[str] = mapped_column(String(100), nullable=False, default="")
    utm_term: Mapped[str] = mapped_column(String(100), nullable=False, default="")
    ad_click: Mapped[str] = mapped_column(String(10), nullable=False, default="")
    country: Mapped[str] = mapped_column(String(2), nullable=False, default="")
    city: Mapped[str] = mapped_column(String(100), nullable=False, default="")
    device: Mapped[str] = mapped_column(String(10), nullable=False, default="")
    os: Mapped[str] = mapped_column(String(20), nullable=False, default="")
    browser: Mapped[str] = mapped_column(String(30), nullable=False, default="")
    lang: Mapped[str] = mapped_column(String(2), nullable=False, default="")
    test: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    data: Mapped[dict] = mapped_column(JSONB, nullable=False, default=dict)


class SiteStatsSalt(Base):
    """Случайная соль кода посетителя: одна строка на текущие сутки (UTC), вчерашняя удаляется."""

    __tablename__ = "site_stats_salt"

    day: Mapped[date] = mapped_column(Date, primary_key=True)
    salt: Mapped[str] = mapped_column(String(64), nullable=False)
