"""Create lead + consent in DB, then send email notifications in the background."""

import logging

from fastapi import BackgroundTasks, HTTPException, Request
from sqlalchemy.orm import Session

from app.config import settings
from app.core.client_ip import get_client_ip
from app.models import Consent, Lead
from app.services.app_settings import get_lead_notification_emails
from app.services.email import (
    send_lead_confirmation,
    send_lead_notification,
)
from app.services.geoip import resolve_and_store_geo

logger = logging.getLogger(__name__)


def submit_lead(
    db: Session,
    request: Request,
    lead_type: str,
    payload: dict,
    honeypot: str | None,
    source: str | None = None,
    background_tasks: BackgroundTasks | None = None,
    send_confirmation: bool = True,
) -> Lead:
    if honeypot and honeypot.strip():
        raise HTTPException(status_code=400, detail="Invalid request")

    lead = Lead(
        type=lead_type,
        payload=payload,
        source=source or "landing",
        page=payload.get("page"),
    )
    db.add(lead)
    db.flush()

    # Только проверенный IP (app/core/client_ip.py): подделанный X-Forwarded-For длиннее 45 символов
    # раньше ронял сохранение заявки с ошибкой 500.
    ip_address = get_client_ip(request)
    user_agent = (request.headers.get("user-agent") or "")[:1000] or None
    referer = (request.headers.get("referer") or "")[:2000] or None

    consent = Consent(
        lead_id=lead.id,
        ip_address=ip_address,
        policy_version=settings.POLICY_VERSION,
        user_agent=user_agent,
        referer=referer,
    )
    db.add(consent)
    db.commit()
    db.refresh(lead)
    db.refresh(consent)

    if background_tasks and ip_address and consent.id:
        background_tasks.add_task(resolve_and_store_geo, consent.id, ip_address)

    # Получателей читаем сейчас (сессия БД закрывается до фоновых задач), а сами письма уходят
    # после ответа посетителю: медленный почтовый сервис больше не держит форму и не вызывает
    # повторных отправок и дублей заявок.
    try:
        recipients = get_lead_notification_emails(db)
    except Exception:
        logger.exception("Failed to load lead notification recipients")
        recipients = None

    jobs = [
        (send_lead_notification, (lead_type, lead.payload, lead.created_at), {"source": source, "recipients": recipients}),
    ]
    if send_confirmation:
        jobs.append((send_lead_confirmation, (lead_type, lead.payload, lead.created_at), {"source": source}))

    for func, args, kwargs in jobs:
        if background_tasks is not None:
            background_tasks.add_task(_safe_call, func, *args, **kwargs)
        else:
            _safe_call(func, *args, **kwargs)

    return lead


def _safe_call(func, *args, **kwargs) -> None:
    try:
        func(*args, **kwargs)
    except Exception:
        logger.exception("Lead email task failed", extra={"task": getattr(func, "__name__", str(func))})
