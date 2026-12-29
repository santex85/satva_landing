from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    # App
    APP_VERSION: str = "0.1.0"
    DEBUG: bool = False

    # Database. postgresql:// is rewritten to psycopg2: SQLAlchemy 2.1
    # otherwise selects psycopg v3, which is not installed.
    DATABASE_URL: str = "postgresql://postgres:postgres@localhost:5432/satva"

    @field_validator("DATABASE_URL", mode="before")
    @classmethod
    def use_psycopg2_driver(cls, value: str) -> str:
        if isinstance(value, str) and value.startswith("postgresql://"):
            return "postgresql+psycopg2://" + value[len("postgresql://") :]
        if isinstance(value, str) and value.startswith("postgres://"):
            return "postgresql+psycopg2://" + value[len("postgres://") :]
        return value

    # JWT
    JWT_SECRET: str = "change-me-in-production"
    JWT_ALGORITHM: str = "HS256"
    JWT_EXPIRE_MINUTES: int = 60 * 24  # 24 hours

    # CORS
    CORS_ORIGINS: str = "http://localhost,http://127.0.0.1"

    # Resend (email-уведомления о заявках). Без RESEND_API_KEY письма не шлются —
    # заявка всё равно сохраняется в БД, ответ пользователю остаётся успешным.
    RESEND_API_KEY: str = ""
    RESEND_FROM: str = ""
    RESEND_TO: str = ""

    # Tawk JavaScript API key (Administration → Overview → JavaScript API → Key).
    # Нужен для login() с hash — телефон попадает в поле Contact (E.164).
    TAWK_JS_API_KEY: str = ""

    # Cloudflare Turnstile (на Host localhost/127.0.0.1 проверка отключена; пустой secret + DEBUG=true — тоже пропуск)
    TURNSTILE_SECRET_KEY: str = ""
    TURNSTILE_SITE_KEY: str = ""

    # Policy version for consents
    POLICY_VERSION: str = "2026-12-29"

    # Meta Ads (Pixel browser + Conversions API)
    META_PIXEL_ID: str = ""
    META_CAPI_TOKEN: str = ""

    # Umami Cloud analytics (admin dashboard proxy)
    UMAMI_API_KEY: str = ""
    UMAMI_WEBSITE_ID: str = ""
    UMAMI_API_BASE: str = "https://api.umami.is/v1"

    # Своя статистика посещений (app/api/site_stats.py).
    # STATS_API_KEY — ключ выдачи для Сато, не короче 32 знаков; пустой — выдача закрыта.
    STATS_API_KEY: str = ""
    STATS_ALLOWED_IPS: str = "95.111.193.144"
    # С каких сайтов принимаем события (заголовок Origin)
    STATS_ORIGINS: str = (
        "https://satvasamui.com,https://www.satvasamui.com,https://satvasamui.ru,https://www.satvasamui.ru"
    )
    # База «IP → страна и город» и её ежемесячное скачивание с db-ip.com
    GEO_CITY_DB: str = "/data/geo/city.mmdb"
    GEO_CITY_AUTO_UPDATE: bool = False

    # Admin panel
    ADMIN_PATH: str = "samui-ctl-x7f2"
    SITE_BASE_URL: str = "https://satvasamui.com"
    INVITE_EXPIRE_HOURS: int = 72
    PASSWORD_RESET_EXPIRE_MINUTES: int = 60


settings = Settings()
