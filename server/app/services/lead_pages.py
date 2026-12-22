"""Страница сайта, с которой пришла заявка: один справочник для писем, админки и CSV.

Форма присылает «хост + путь» (satvasamui.ru/veg/); сервер сводит его к ключу страницы (ru-veg).
Русские страницы открываются и на .com под /ru/ — это тот же ключ. Незнакомый адрес хранится
как есть («localhost/veg/»), чтобы заявка не терялась, но в фильтре админки он попадает в «Другое».
"""

import re
from urllib.parse import urlsplit

# key: (короткая подпись для таблицы, полная подпись для письма и карточки, адрес страницы)
LEAD_PAGES: dict[str, tuple[str, str, str]] = {
    "ru-home": ("RU · йога-тур", "Русский сайт — йога-тур (главная)", "https://satvasamui.ru/"),
    "ru-veg": ("RU · вег. отель", "Русский сайт — вегетарианский отель (/veg/)", "https://satvasamui.ru/veg/"),
    "ru-hotel": ("RU · отель", "Русский сайт — отель (/hotel/)", "https://satvasamui.ru/hotel/"),
    "ru-partners": ("RU · партнёры", "Русский сайт — партнёрский (/partners/)", "https://satvasamui.ru/partners/"),
    "en-home": ("EN · йога-тур", "Английский сайт — йога-тур (главная)", "https://satvasamui.com/"),
    "en-veg": ("EN · вег. отель", "Английский сайт — вегетарианский отель (/veg/)", "https://satvasamui.com/veg/"),
    "en-partners": ("EN · партнёры", "Английский сайт — партнёрский (/partners/)", "https://satvasamui.com/partners/"),
}

# Путь (без хоста) → страница. На .ru пути идут от frontend/ru/, на .com русские страницы — под /ru/.
_RU_PATHS = {"/": "ru-home", "/veg/": "ru-veg", "/hotel/": "ru-hotel", "/partners/": "ru-partners"}
_EN_PATHS = {"/": "en-home", "/yoga/": "en-home", "/veg/": "en-veg", "/partners/": "en-partners"}

_LIVE_HOSTS = frozenset({"satvasamui.com", "www.satvasamui.com", "satvasamui.ru", "www.satvasamui.ru"})

_RAW_RE = re.compile(r"^[a-z0-9.-]{1,100}(/[a-z0-9._~/-]{0,100})?$")


def _normalize_path(path: str) -> str:
    path = re.sub(r"/{2,}", "/", path or "/")
    path = re.sub(r"(index)?\.html?$", "", path)
    if not path.endswith("/"):
        path += "/"
    if not path.startswith("/"):
        path = "/" + path
    return path


def page_key(raw: str | None) -> str | None:
    """«satvasamui.ru/veg/» → «ru-veg». Ключ из справочника принимается как есть."""
    if raw is None:
        return None
    text = str(raw).strip().lower()
    if not text:
        return None
    if text in LEAD_PAGES:
        return text
    text = re.sub(r"^https?://", "", text).split("?", 1)[0].split("#", 1)[0]
    host, _, path = text.partition("/")
    host = host.split(":", 1)[0]
    if host.startswith("www."):
        host = host[4:]
    path = _normalize_path("/" + path)

    if host == "satvasamui.ru":
        return _RU_PATHS.get(path) or _raw(host, path)
    if host == "satvasamui.com":
        if path == "/ru/" or path.startswith("/ru/"):
            return _RU_PATHS.get(path[3:] or "/") or _raw(host, path)
        return _EN_PATHS.get(path) or _raw(host, path)
    return _raw(host, path)


def _raw(host: str, path: str) -> str | None:
    value = f"{host}{path}"[:200]
    return value if _RAW_RE.match(value) else None


def page_short_label(key: str | None) -> str:
    if not key:
        return "—"
    entry = LEAD_PAGES.get(key)
    return entry[0] if entry else key


def page_full_label(key: str | None) -> str:
    if not key:
        return "не определена"
    entry = LEAD_PAGES.get(key)
    return entry[1] if entry else key


def page_url(key: str | None) -> str | None:
    entry = LEAD_PAGES.get(key or "")
    return entry[2] if entry else None


def is_live_site(page: str | None, origin: str | None) -> bool:
    """Форма отправлена с боевого сайта, а не с локальной копии или IP-адреса.

    page — результат page_key(); если страницы нет (старый скрипт в кэше гостя), смотрим заголовок
    Origin или Referer. Не известно ничего (запрос не из браузера) — считаем, что не с сайта.
    """
    if page:
        return page in LEAD_PAGES or page.partition("/")[0] in _LIVE_HOSTS
    try:
        return urlsplit(origin or "").hostname in _LIVE_HOSTS
    except ValueError:
        return False


def pages_for_filter() -> list[dict]:
    return [{"key": key, "label": short} for key, (short, _full, _url) in LEAD_PAGES.items()]
