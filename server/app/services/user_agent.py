"""Устройство, система и браузер из User-Agent. Сам User-Agent нигде не сохраняется."""

import re

# CUBOT — марка телефонов, а не бот
_BOT = re.compile(
    r"(?<!cu)bots?(\b|_)|crawl|spider|slurp|headless|lighthouse|pagespeed|facebookexternalhit|facebookcatalog|"
    r"meta-external|whatsapp/|preview|monitor|uptime|scrap|fetch|python|curl|wget|httpx|okhttp|axios|java/|"
    r"go-http|libwww|ruby|perl|php|node|phantom|selenium|puppeteer|playwright|google-|googleother|yandex\.com/bots|bingpreview",
    re.I,
)

# Порядок важен: встроенные браузеры и надстройки над Chrome содержат и «Chrome», и «Safari»
_BROWSERS = (
    ("Instagram", r"Instagram"),
    ("Threads", r"Barcelona"),
    ("Facebook", r"FBAN|FBAV|FB_IAB|FBIOS"),
    ("TikTok", r"BytedanceWebview|musical_ly|TikTok"),
    ("Telegram", r"Telegram"),
    ("VK", r"VKAndroidApp|com\.vk\.|vkclient"),
    ("Yandex", r"YaBrowser|YaApp|YaSearch"),
    ("Samsung Internet", r"SamsungBrowser"),
    ("MIUI Browser", r"MiuiBrowser"),
    ("Edge", r"Edg(e|A|iOS)?/"),
    ("Opera", r"OPR/|Opera|OPiOS|OPT/"),
    ("Google App", r"GSA/"),
    ("Firefox", r"Firefox|FxiOS"),
    ("Chrome", r"Chrome|CriOS"),
    ("Safari", r"Safari|AppleWebKit"),
)

_SYSTEMS = (
    ("iOS", r"iPhone|iPad|iPod"),
    ("Android", r"Android"),
    ("Windows", r"Windows"),
    ("ChromeOS", r"CrOS"),
    ("macOS", r"Macintosh|Mac OS X"),
    ("Linux", r"Linux"),
)


def is_bot(ua: str) -> bool:
    return not ua.strip() or bool(_BOT.search(ua))


def _first(rules: tuple[tuple[str, str], ...], ua: str) -> str:
    return next((name for name, pattern in rules if re.search(pattern, ua)), "")


def parse_user_agent(ua: str) -> dict[str, str]:
    if re.search(r"iPad|Tablet", ua) or ("Android" in ua and "Mobile" not in ua):
        device = "tablet"
    elif re.search(r"iPhone|iPod|Android|Mobile", ua):
        device = "mobile"
    else:
        device = "desktop"
    return {"device": device, "os": _first(_SYSTEMS, ua), "browser": _first(_BROWSERS, ua)}
