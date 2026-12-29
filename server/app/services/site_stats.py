"""Своя обезличенная статистика: запись событий и выдача по порядку номеров."""

import hashlib
import hmac
import re
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any

from sqlalchemy import delete, select, text
from sqlalchemy.orm import Session

from app.models import SiteEvent, SiteStatsSalt

VISIT_GAP = timedelta(minutes=30)
KEEP_MONTHS = 13

# Известные события и их поля (те же, что уходят в Umami). Остальные поля не сохраняются:
# новое поле события в yoga.js или consent.js нужно добавить и сюда.
_AD = {"campaign", "content"}
EVENT_FIELDS: dict[str, set[str]] = {
    "pageview": set(),
    "page-leave": {"active_s"},
    "ad-visit": {"source"} | _AD,
    "cta-click": {"place", "target"} | _AD,
    "nav-click": {"to"} | _AD,
    "outbound-link-click": {"channel", "place", "messenger"} | _AD,
    "section-view": {"section"} | _AD,
    "form-view": {"form"} | _AD,
    "form-open": {"form", "place"} | _AD,
    "form-start": {"form"} | _AD,
    "form-error": {"form", "reason", "status"} | _AD,
    "lead-submit": {
        "lead_ref", "page", "source", "procedure", "package", "lang", "utm_source", "medium", "ad_click",
    } | _AD,
    "recipes-request": {"source", "utm_source", "ad_click"} | _AD,
    "consent": {"choice", "marketing"},
}

UTM_FIELDS = ("utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term")

# Произвольный номер блокировки Postgres, общий для всех записей статистики
_LOCK_ID = 7301914


def clean_text(value: Any, limit: int) -> str:
    """Короткая строка без управляющих символов; строку с адресом почты не храним совсем."""
    out = re.sub(r"[\x00-\x1f\x7f\ud800-\udfff]", "", str(value or "")).strip()
    return "" if re.search(r"\S(@|%40)\S+\.\S", out) else out[:limit]


def clean_data(name: str, data: dict[str, Any]) -> dict[str, Any]:
    out: dict[str, Any] = {}
    for key in EVENT_FIELDS[name] & data.keys():
        value = data[key]
        if isinstance(value, bool):
            out[key] = value
        elif isinstance(value, (int, float)):
            if abs(value) < 1e9:  # заодно отсекает NaN и бесконечность: в JSON их нет
                out[key] = value
        elif isinstance(value, str):
            out[key] = clean_text(value, 200)
    return out


def _months_ago(now: datetime, months: int) -> datetime:
    total = now.year * 12 + now.month - 1 - months
    return now.replace(year=total // 12, month=total % 12 + 1, day=min(now.day, 28))


def _salt_for_today(db: Session, now: datetime) -> str:
    """Соль текущих суток. С первым событием новых суток: старая соль и записи старше 13 месяцев удаляются."""
    today = now.date()
    row = db.get(SiteStatsSalt, today)
    if row:
        return row.salt
    db.execute(delete(SiteStatsSalt).where(SiteStatsSalt.day != today))
    db.execute(delete(SiteEvent).where(SiteEvent.at < _months_ago(now, KEEP_MONTHS)))
    row = SiteStatsSalt(day=today, salt=secrets.token_hex(32))
    db.add(row)
    db.flush()
    return row.salt


def record_event(db: Session, *, ip: str, user_agent: str, now: datetime | None = None, **fields: Any) -> SiteEvent:
    """Записать событие. ip и user_agent нужны только для кода посетителя и дальше не идут."""
    # Записи идут строго по одной: номер, выданный раньше, и виден раньше. Иначе Сато, спрашивая
    # «после номера N», мог бы пропустить запись с меньшим номером, которая сохранилась чуть позже.
    db.execute(text("SET LOCAL lock_timeout = '3s'"))
    db.execute(text("SELECT pg_advisory_xact_lock(:id)"), {"id": _LOCK_ID})
    now = now or datetime.now(timezone.utc)
    salt = _salt_for_today(db, now)
    visitor = hmac.new(salt.encode(), f"{ip}\n{user_agent}".encode("utf-8", "replace"), hashlib.sha256).hexdigest()[:32]
    last = db.execute(
        select(SiteEvent.visit, SiteEvent.at).where(SiteEvent.visitor == visitor).order_by(SiteEvent.id.desc()).limit(1)
    ).first()
    visit = last.visit if last and now - last.at < VISIT_GAP else secrets.token_hex(16)
    event = SiteEvent(at=now, visitor=visitor, visit=visit, **fields)
    db.add(event)
    db.commit()
    return event


def _as_dict(e: SiteEvent) -> dict[str, Any]:
    out: dict[str, Any] = {"id": e.id, "at": e.at.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")}
    for key in (
        "name", "visitor", "visit", "host", "path", "referrer", *UTM_FIELDS, "ad_click",
        "country", "city", "device", "os", "browser", "lang", "test", "data",
    ):
        out[key] = getattr(e, key)
    return out


def list_events(db: Session, after: int, limit: int) -> dict[str, Any]:
    rows = db.scalars(select(SiteEvent).where(SiteEvent.id > after).order_by(SiteEvent.id).limit(limit + 1)).all()
    page = rows[:limit]
    return {
        "events": [_as_dict(e) for e in page],
        "last_id": page[-1].id if page else after,
        "more": len(rows) > limit,
    }
