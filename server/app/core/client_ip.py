"""IP посетителя за прокси.

Цепочка в проде: nginx на хосте → nginx в контейнере → uvicorn. Контейнерный nginx (nginx.conf,
модуль real_ip) восстанавливает настоящий адрес клиента из X-Real-IP, который выставляет nginx
на хосте, и передаёт его дальше в X-Real-IP. Сам uvicorn видит только адрес контейнера nginx,
а самый левый адрес в X-Forwarded-For посетитель может подделать — поэтому берём X-Real-IP.
Приложение недоступно снаружи напрямую (порт 8000 открыт только внутри docker-сети).
"""

import ipaddress

from starlette.requests import Request


def _valid_ip(value: str | None) -> str | None:
    if not value:
        return None
    value = value.strip()
    try:
        return str(ipaddress.ip_address(value))
    except ValueError:
        return None


def get_client_ip(request: Request) -> str | None:
    """Настоящий IP посетителя или None, если его не удалось определить."""
    real_ip = _valid_ip(request.headers.get("x-real-ip"))
    if real_ip:
        return real_ip
    return _valid_ip(request.client.host if request.client else None)


def rate_limit_key(request: Request) -> str:
    """Ключ для лимита запросов: свой у каждого посетителя, а не один на всех."""
    return get_client_ip(request) or "unknown"
