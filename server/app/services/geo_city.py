"""Страна и город по IP из локальной базы DB-IP City Lite: адрес посетителя никуда не отправляется.

База (около 60 МБ в архиве) обновляется раз в месяц. Качает её само приложение в фоне, если задан
GEO_CITY_AUTO_UPDATE; файл лежит в отдельном томе и переживает пересборку контейнера.
Базы нет или она испорчена — страна и город остаются пустыми, остальное работает.
Лицензия CC BY 4.0: ссылка на db-ip.com стоит в политике конфиденциальности.
"""

import gzip
import logging
import re
import shutil
import threading
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

import httpx
import maxminddb

from app.config import settings

logger = logging.getLogger(__name__)

DOWNLOAD_URL = "https://download.db-ip.com/free/dbip-city-lite-{month}.mmdb.gz"
CHECK_EVERY_S = 24 * 3600
MAX_AGE_S = 32 * 24 * 3600

_reader: maxminddb.Reader | None = None
_open_attempted = False


def _open() -> None:
    """Старый reader не закрываем: в нём может идти поиск, память освободит сборщик мусора."""
    global _reader, _open_attempted
    _open_attempted = True
    path = Path(settings.GEO_CITY_DB)
    if not path.is_file():
        return
    try:
        _reader = maxminddb.open_database(str(path), maxminddb.MODE_MMAP)
    except Exception as exc:
        logger.warning("City database is unreadable", extra={"error": type(exc).__name__})


def lookup(ip: str | None) -> tuple[str, str]:
    """(код страны, город по-английски) или пустые строки."""
    if not _open_attempted:
        _open()
    if not ip or _reader is None:
        return "", ""
    try:
        row = _reader.get(ip) or {}
        country = str((row.get("country") or {}).get("iso_code") or "")[:2]
        city = str(((row.get("city") or {}).get("names") or {}).get("en") or "")
    except Exception:
        return "", ""
    # «Bangkok (Watthana)» → «Bangkok»: район не нужен
    return country, re.sub(r"\s*\(.*\)$", "", city)[:100]


def update(now: datetime | None = None) -> bool:
    """Скачать свежую базу: этого месяца, а если её ещё не выложили — прошлого."""
    now = now or datetime.now(timezone.utc)
    path = Path(settings.GEO_CITY_DB)
    path.parent.mkdir(parents=True, exist_ok=True)
    packed, fresh = path.with_suffix(".gz.tmp"), path.with_suffix(".tmp")
    try:
        for month in (now, now.replace(day=1) - timedelta(days=1)):
            try:
                with httpx.stream("GET", DOWNLOAD_URL.format(month=month.strftime("%Y-%m")), timeout=60) as r:
                    r.raise_for_status()
                    with packed.open("wb") as out:
                        for chunk in r.iter_bytes():
                            out.write(chunk)
                with gzip.open(packed, "rb") as src, fresh.open("wb") as out:
                    shutil.copyfileobj(src, out)
                maxminddb.open_database(str(fresh), maxminddb.MODE_MMAP).close()
                fresh.replace(path)
                _open()
                logger.info("City database updated")
                return True
            except Exception as exc:
                logger.warning("City database update failed", extra={"error": type(exc).__name__})
        return False
    finally:
        packed.unlink(missing_ok=True)
        fresh.unlink(missing_ok=True)


def _update_loop() -> None:
    while True:
        try:
            path = Path(settings.GEO_CITY_DB)
            if not path.is_file() or time.time() - path.stat().st_mtime > MAX_AGE_S:
                update()
        except Exception as exc:
            logger.warning("City database update failed", extra={"error": type(exc).__name__})
        time.sleep(CHECK_EVERY_S)


def start_auto_update() -> None:
    if settings.GEO_CITY_AUTO_UPDATE:
        threading.Thread(target=_update_loop, name="geo-city-update", daemon=True).start()
