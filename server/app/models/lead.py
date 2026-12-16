import uuid
from datetime import datetime, timezone
from sqlalchemy import Boolean, String, DateTime, ForeignKey, Text
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base




def _utcnow() -> datetime:
    return datetime.now(timezone.utc)

class LeadType:
    CONTACT = "contact"
    PROCEDURE_BOOKING = "procedure_booking"
    PACKAGE_CHOICE = "package_choice"
    INFO_REQUEST = "info_request"  # только e-mail: «Получить всю информацию» (/veg/)
    RECIPES_REQUEST = "recipes_request"  # e-mail или телефон: рецепты от шеф-повара (/veg/)


class LeadStatus:
    NEW = "new"
    IN_PROGRESS = "in_progress"
    CONTACTED = "contacted"
    BOOKED = "booked"
    CANCELLED = "cancelled"
    SPAM = "spam"


LEAD_STATUSES = frozenset(
    {
        LeadStatus.NEW,
        LeadStatus.IN_PROGRESS,
        LeadStatus.CONTACTED,
        LeadStatus.BOOKED,
        LeadStatus.CANCELLED,
        LeadStatus.SPAM,
    }
)


class Lead(Base):
    __tablename__ = "leads"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    type: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    payload: Mapped[dict] = mapped_column(JSONB, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)
    source: Mapped[str | None] = mapped_column(String(64), nullable=True)
    # Страница сайта, с которой пришла заявка: ключ из app/services/lead_pages.py (ru-veg, en-home…)
    page: Mapped[str | None] = mapped_column(String(200), index=True, nullable=True)
    status: Mapped[str] = mapped_column(String(32), index=True, nullable=False, default=LeadStatus.NEW)
    archived_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), index=True, nullable=True)
    updated_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
        onupdate=_utcnow,
    )
    promo_id: Mapped[str | None] = mapped_column(Text, nullable=True)
    promo_optin: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default="false", default=False)

    consents: Mapped[list["Consent"]] = relationship("Consent", back_populates="lead", cascade="all, delete-orphan")
    notes: Mapped[list["LeadNote"]] = relationship("LeadNote", back_populates="lead", cascade="all, delete-orphan")


class Consent(Base):
    __tablename__ = "consents"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    lead_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("leads.id", ondelete="CASCADE"), nullable=False)
    ip_address: Mapped[str | None] = mapped_column(String(45), nullable=True)
    geo_country: Mapped[str | None] = mapped_column(String(128), nullable=True)
    geo_country_code: Mapped[str | None] = mapped_column(String(2), nullable=True)
    geo_city: Mapped[str | None] = mapped_column(String(128), nullable=True)
    geo_resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    consent_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)
    policy_version: Mapped[str] = mapped_column(String(64), nullable=False)
    user_agent: Mapped[str | None] = mapped_column(Text, nullable=True)
    referer: Mapped[str | None] = mapped_column(Text, nullable=True)

    lead: Mapped["Lead"] = relationship("Lead", back_populates="consents")
