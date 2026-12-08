"""Cloudflare Turnstile server-side verification."""

import logging
from typing import Any

import httpx
from fastapi import HTTPException, Request

from app.config import settings
from app.core.client_ip import get_client_ip

logger = logging.getLogger(__name__)

TURNSTILE_VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify"


def verify_turnstile_or_skip(request: Request, captcha_token: str | None) -> None:
    """
    Если TURNSTILE_SECRET_KEY пустой и (DEBUG или нет site key) — пропуск (локальная разработка).
    Если секрета нет, а site key задан и не DEBUG — 503.
    Иначе — проверка токена у Cloudflare.

    Пропуска по заголовку Host больше нет: на проде запрос с «Host: localhost» на IP сервера
    проходил без капчи (nginx на хосте отдаёт такой запрос в приложение как есть).
    """
    secret = (settings.TURNSTILE_SECRET_KEY or "").strip()
    site_key = (settings.TURNSTILE_SITE_KEY or "").strip()
    if not secret:
        if settings.DEBUG or not site_key:
            return
        logger.error("TURNSTILE_SECRET_KEY not set in production")
        raise HTTPException(
            status_code=503,
            detail="Проверка капчи не настроена на сервере",
        )

    token = (captcha_token or "").strip()
    if not token:
        raise HTTPException(status_code=400, detail="Пройдите проверку капчи")

    remote_ip = get_client_ip(request)

    data: dict[str, Any] = {"secret": secret, "response": token}
    if remote_ip:
        data["remoteip"] = remote_ip

    try:
        with httpx.Client(timeout=10.0) as client:
            r = client.post(TURNSTILE_VERIFY_URL, data=data)
            r.raise_for_status()
            body = r.json()
    except Exception as e:
        logger.error("Turnstile verify request failed", extra={"error": str(e)}, exc_info=True)
        raise HTTPException(
            status_code=503,
            detail="Не удалось проверить капчу. Попробуйте позже.",
        ) from e

    if not body.get("success"):
        errors = body.get("error-codes") or []
        logger.warning("Turnstile verification failed", extra={"error_codes": errors})
        raise HTTPException(status_code=400, detail="Проверка капчи не пройдена")
