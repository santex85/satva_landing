"""Своя статистика посещений: приём событий со страниц и закрытая выдача для Сато."""

import asyncio
import hashlib
import hmac
import json
import logging
import secrets
from typing import Any, Literal
from urllib.parse import urlsplit

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel, Field, ValidationError
from sqlalchemy.orm import Session

from app.config import settings
from app.core.client_ip import get_client_ip
from app.core.database import SessionLocal, get_db
from app.core.rate_limit import limiter
from app.services import geo_city
from app.services.site_stats import EVENT_FIELDS, UTM_FIELDS, clean_data, clean_text, list_events, record_event
from app.services.user_agent import is_bot, parse_user_agent

logger = logging.getLogger(__name__)

router = APIRouter()

MAX_BODY = 4096

# Ключ лимита — хеш, а не сам IP: slowapi пишет ключ в журнал при превышении
_limit_secret = secrets.token_bytes(32)

# Статистика занимает не больше одного соединения с базой: наплыв событий не должен мешать заявкам
_write_lock = asyncio.Lock()


def _hashed_ip(request: Request) -> str:
    return hmac.new(_limit_secret, (get_client_ip(request) or "unknown").encode(), hashlib.sha256).hexdigest()


class CollectEvent(BaseModel):
    name: str = Field(max_length=32)
    path: str = Field(default="/", max_length=2000)
    referrer: str = Field(default="", max_length=2000)
    utm_source: str = ""
    utm_medium: str = ""
    utm_campaign: str = ""
    utm_content: str = ""
    utm_term: str = ""
    ad_click: Literal["", "meta", "google", "yandex"] = ""
    lang: Literal["", "ru", "en"] = ""
    data: dict[str, Any] = Field(default_factory=dict)


def _split(value: str) -> list[str]:
    return [v.strip() for v in value.split(",") if v.strip()]


async def _read_body(request: Request) -> bytes:
    body = b""
    async for chunk in request.stream():
        body += chunk
        if len(body) > MAX_BODY:
            raise HTTPException(413)
    return body


def _store(ip: str, user_agent: str, fields: dict[str, Any]) -> None:
    country, city = geo_city.lookup(ip)
    with SessionLocal() as db:
        record_event(
            db, ip=ip, user_agent=user_agent, country=country, city=city, **parse_user_agent(user_agent), **fields
        )


@router.post("/collect", status_code=204)
@limiter.limit("60/minute", key_func=_hashed_ip)
async def collect(request: Request) -> Response:
    origin = request.headers.get("origin") or ""
    if origin not in _split(settings.STATS_ORIGINS):
        raise HTTPException(403)
    body = await _read_body(request)
    try:
        event = CollectEvent.model_validate(json.loads(body))
    except (ValueError, ValidationError, RecursionError):
        raise HTTPException(422) from None
    if event.name not in EVENT_FIELDS:
        raise HTTPException(422)

    ip = get_client_ip(request)
    user_agent = request.headers.get("user-agent") or ""
    if not ip or is_bot(user_agent):
        return Response(status_code=204)

    path = event.path.split("?")[0].split("#")[0]
    referrer = urlsplit(event.referrer).hostname if "/" in event.referrer else event.referrer
    fields = {
        "name": event.name,
        "host": (urlsplit(origin).hostname or "").removeprefix("www."),
        "path": clean_text(path if path.startswith("/") else "/", 300) or "/",
        "referrer": clean_text(referrer, 253).removeprefix("www."),
        "ad_click": event.ad_click,
        "lang": event.lang,
        "test": event.utm_source.strip() == "test",
        "data": clean_data(event.name, event.data),
        **{key: clean_text(getattr(event, key), 100) for key in UTM_FIELDS},
    }
    try:
        async with _write_lock:
            await run_in_threadpool(_store, ip, user_agent, fields)
    except Exception as exc:
        # Только тип ошибки: текст ошибки базы содержит саму запись
        logger.error("Site event was not saved", extra={"error": type(exc).__name__})
        raise HTTPException(503) from None
    return Response(status_code=204)


def require_stats_access(request: Request) -> None:
    """Ключ и адрес Сато. Причину отказа пишем только в журнал, наружу всегда один и тот же 401."""
    key = settings.STATS_API_KEY.strip()
    scheme, _, token = (request.headers.get("authorization") or "").partition(" ")
    key_ok = len(key) >= 32 and scheme.lower() == "bearer" and hmac.compare_digest(token.strip().encode(), key.encode())
    ip_ok = get_client_ip(request) in _split(settings.STATS_ALLOWED_IPS)
    if key_ok and ip_ok:
        return
    reason = "address" if key_ok else ("key" if len(key) >= 32 else "STATS_API_KEY is not set or too short")
    logger.warning("Stats access denied", extra={"reason": reason})
    raise HTTPException(401)


@router.get("/stats/events", dependencies=[Depends(require_stats_access)])
@limiter.limit("30/minute")
def stats_events(
    request: Request,
    after: int = Query(default=0, ge=0, lt=2**63),
    limit: int = Query(default=1000, ge=1, le=1000),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    return list_events(db, after, limit)
