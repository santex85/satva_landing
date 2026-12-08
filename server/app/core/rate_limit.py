from slowapi import Limiter

from app.core.client_ip import rate_limit_key

# Ключ — настоящий IP посетителя (см. app/core/client_ip.py). Раньше get_remote_address видел
# только адрес контейнера nginx, и лимит был один на всех посетителей сайта.
limiter = Limiter(key_func=rate_limit_key)
