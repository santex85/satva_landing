import uuid
import time
import logging
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.middleware.cors import CORSMiddleware
from starlette.requests import Request
from starlette.responses import Response

from app.core.client_ip import get_client_ip

logger = logging.getLogger(__name__)

COLLECT_PATH = "/api/collect"
STATS_PATH = "/api/stats/"


class SiteCORSMiddleware(CORSMiddleware):
    """CORS для страниц сайта. Выдача статистики — только сервер к серверу, без CORS-заголовков."""

    async def __call__(self, scope, receive, send) -> None:
        if scope["type"] == "http" and scope["path"].startswith(STATS_PATH):
            await self.app(scope, receive, send)
            return
        await super().__call__(scope, receive, send)


class RequestIdMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next) -> Response:
        request_id = request.headers.get("x-request-id") or str(uuid.uuid4())
        request.state.request_id = request_id
        start = time.perf_counter()
        response = await call_next(request)
        duration_ms = (time.perf_counter() - start) * 1000
        response.headers["X-Request-Id"] = request_id
        if request.url.path.startswith(STATS_PATH):
            response.headers["Cache-Control"] = "no-store"
        # Рядом с событием статистики IP не пишем: по времени его можно было бы связать с записью
        ip = None if request.url.path == COLLECT_PATH else get_client_ip(request)
        extra = {
            "request_id": request_id,
            "path": request.url.path,
            "method": request.method,
            "ip": ip,
            "status": response.status_code,
            "duration_ms": round(duration_ms, 2),
        }
        logger.info("request", extra=extra)
        return response
