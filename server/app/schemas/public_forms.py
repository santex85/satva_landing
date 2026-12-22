import re
from datetime import date, timedelta

from pydantic import BaseModel, EmailStr, Field, field_validator, model_validator

from app.services.lead_pages import page_key

_LEAD_SOURCE_WHITELIST = frozenset({"landing", "popup", "footer", "yoga-bridge"})
_LEAD_LANG_WHITELIST = frozenset({"en", "ru"})
# Буквы любого алфавита (включая комбинируемые знаки — тайские имена), пробел, дефис, апостроф.
_NAME_RE = re.compile(r"^(?:[^\W\d_]|[\u0300-\u036f\u0e31\u0e34-\u0e3a\u0e47-\u0e4e]|[ '’\-])+$")
# Даты заезда/выезда: не раньше вчера (часовые пояса) и не дальше 3 лет.
_STAY_PAST_DAYS = 1
_STAY_FUTURE_DAYS = 3 * 366
# Формат куки Meta: fb.<субдомен>.<время в мс>.<значение>
_META_COOKIE_RE = re.compile(r"^fb\.\d\.\d{10,16}\.[A-Za-z0-9_.\-]{1,480}$")

_FIRST_PAGE_RE = re.compile(r"^[a-z0-9.-]{1,253}(/[a-z0-9._~%/-]{0,300})?$")
_HOST_RE = re.compile(r"^[a-z0-9.-]{1,253}$")

# Откуда пришёл гость: эти поля обе формы сохраняют в заявке (payload) как есть
ATTRIBUTION_KEYS = (
    "utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term",
    "fbclid", "gclid", "gbraid", "wbraid", "yclid",
    "first_page", "referrer_host",
)


def _clean_visit_value(value, pattern: re.Pattern) -> str | None:
    """Без параметров адреса и мусора. Неподходящее значение отбрасываем, заявку из-за него не теряем."""
    if not isinstance(value, str):
        return None
    text = value.strip().lower().split("?", 1)[0].split("#", 1)[0]
    return text if pattern.match(text) else None


class LeadSubmissionBase(BaseModel):
    """Общие поля для публичных форм заявок."""

    name: str = Field(..., min_length=2, max_length=200)
    phone: str = Field(..., min_length=10, max_length=48)
    consent: bool = Field(..., description="Must be true")
    website: str | None = Field(None, description="Honeypot - must be empty")
    captcha_token: str | None = Field(None, description="Cloudflare Turnstile token")
    source: str | None = Field(None, max_length=32)
    lang: str | None = Field(None, max_length=8, description="Site language: en or ru")
    email: EmailStr | None = Field(None, description="Необязательный email для связи")
    utm_source: str | None = Field(None, max_length=256)
    utm_medium: str | None = Field(None, max_length=256)
    utm_campaign: str | None = Field(None, max_length=256)
    utm_content: str | None = Field(None, max_length=256)
    utm_term: str | None = Field(None, max_length=256)
    fbclid: str | None = Field(None, max_length=512)
    gclid: str | None = Field(None, max_length=512)
    gbraid: str | None = Field(None, max_length=512)
    wbraid: str | None = Field(None, max_length=512)
    yclid: str | None = Field(None, max_length=512)
    first_page: str | None = Field(None, description="Первая страница визита: хост + путь")
    referrer_host: str | None = Field(None, description="Сайт, с которого пришёл гость: только домен")
    meta_event_id: str | None = Field(None, max_length=128, description="Meta Pixel event_id for CAPI dedup")
    page: str | None = Field(None, max_length=300, description="Страница формы: хост + путь (satvasamui.ru/veg/)")
    # Идентификаторы Meta из куки пикселя (_fbc, _fbp) — только для серверного события «Лид», в заявке не хранятся
    fbc: str | None = Field(None, max_length=512)
    fbp: str | None = Field(None, max_length=256)
    # Гость нажал «Отклонить» (или выключил маркетинг): заявку сохраняем, но в Meta (CAPI) не сообщаем
    marketing_opt_out: bool = False

    @field_validator("fbc", "fbp", mode="before")
    @classmethod
    def meta_cookie_format(cls, v):
        if not isinstance(v, str):
            return None
        v = v.strip()
        return v if _META_COOKIE_RE.match(v) else None

    @field_validator("first_page", mode="before")
    @classmethod
    def first_page_clean(cls, v):
        return _clean_visit_value(v, _FIRST_PAGE_RE)

    @field_validator("referrer_host", mode="before")
    @classmethod
    def referrer_host_clean(cls, v):
        return _clean_visit_value(v, _HOST_RE)

    @field_validator("page", mode="before")
    @classmethod
    def page_to_key(cls, v):
        return page_key(v) if isinstance(v, str) else None

    @field_validator("email", mode="before")
    @classmethod
    def empty_email_to_none(cls, v):
        if v is None:
            return None
        if isinstance(v, str) and not v.strip():
            return None
        return v

    @field_validator("name")
    @classmethod
    def name_letters_only(cls, v: str) -> str:
        # Буквы любого алфавита (José, Zoë, тайские имена), пробел, дефис, апостроф; без цифр и переносов строк.
        v = re.sub(r" {2,}", " ", v.strip())
        if not _NAME_RE.match(v):
            raise ValueError("Имя может содержать только буквы")
        return v

    @field_validator("phone")
    @classmethod
    def phone_format(cls, v: str) -> str:
        digits = re.sub(r"\D", "", v)
        if len(digits) < 10:
            raise ValueError("Телефон должен содержать минимум 10 цифр")
        if len(digits) > 15:
            raise ValueError("Телефон слишком длинный")
        if digits.startswith("66") and len(digits) == 11 and not re.match(r"^66[689]\d{8}$", digits):
            raise ValueError("Введите корректный тайский номер (+66, затем 9 цифр, начиная с 6, 8 или 9)")
        return v.strip()

    @field_validator("consent")
    @classmethod
    def consent_required(cls, v: bool) -> bool:
        if v is not True:
            raise ValueError("Необходимо согласие с политикой конфиденциальности")
        return v

    @field_validator("source", mode="before")
    @classmethod
    def source_whitelist(cls, v):
        if v is None or (isinstance(v, str) and not v.strip()):
            return None
        s = str(v).strip()
        if s.startswith("partner-"):
            base = s[8:]
            return s if base in _LEAD_SOURCE_WHITELIST else None
        return s if s in _LEAD_SOURCE_WHITELIST else None

    @field_validator("lang", mode="before")
    @classmethod
    def lang_whitelist(cls, v):
        if v is None or (isinstance(v, str) and not v.strip()):
            return None
        s = str(v).strip().lower()
        return s if s in _LEAD_LANG_WHITELIST else None

    @field_validator(
        "utm_source",
        "utm_medium",
        "utm_campaign",
        "utm_content",
        "utm_term",
        "fbclid",
        "gclid",
        "gbraid",
        "wbraid",
        "yclid",
        "meta_event_id",
        mode="before",
    )
    @classmethod
    def empty_attribution_to_none(cls, v):
        if v is None:
            return None
        if isinstance(v, str) and not v.strip():
            return None
        return str(v).strip()


class RecipesRequest(BaseModel):
    """POST /api/recipes-request — подписка на рецепты шеф-повара (/veg/): e-mail или телефон, хотя бы одно."""

    email: EmailStr | None = None
    phone: str | None = Field(None, max_length=48)
    consent: bool = Field(..., description="Must be true")
    website: str | None = Field(None, description="Honeypot - must be empty")
    captcha_token: str | None = Field(None, description="Cloudflare Turnstile token")
    lang: str | None = Field(None, max_length=8)
    utm_source: str | None = Field(None, max_length=256)
    utm_medium: str | None = Field(None, max_length=256)
    utm_campaign: str | None = Field(None, max_length=256)
    utm_content: str | None = Field(None, max_length=256)
    utm_term: str | None = Field(None, max_length=256)
    fbclid: str | None = Field(None, max_length=512)
    gclid: str | None = Field(None, max_length=512)
    gbraid: str | None = Field(None, max_length=512)
    wbraid: str | None = Field(None, max_length=512)
    yclid: str | None = Field(None, max_length=512)
    first_page: str | None = Field(None, description="Первая страница визита: хост + путь")
    referrer_host: str | None = Field(None, description="Сайт, с которого пришёл гость: только домен")
    page: str | None = Field(None, max_length=300, description="Страница формы: хост + путь")

    @field_validator("first_page", mode="before")
    @classmethod
    def first_page_clean(cls, v):
        return _clean_visit_value(v, _FIRST_PAGE_RE)

    @field_validator("referrer_host", mode="before")
    @classmethod
    def referrer_host_clean(cls, v):
        return _clean_visit_value(v, _HOST_RE)

    @field_validator("page", mode="before")
    @classmethod
    def page_to_key(cls, v):
        return page_key(v) if isinstance(v, str) else None

    @field_validator("email", "phone", mode="before")
    @classmethod
    def empty_to_none(cls, v):
        if v is None:
            return None
        if isinstance(v, str):
            v = v.strip()
            return v or None
        return v

    @field_validator("phone")
    @classmethod
    def phone_format(cls, v: str | None) -> str | None:
        if v is None:
            return None
        digits = re.sub(r"\D", "", v)
        if len(digits) < 10:
            raise ValueError("Телефон должен содержать минимум 10 цифр")
        if len(digits) > 15:
            raise ValueError("Телефон слишком длинный")
        return v

    @field_validator("consent")
    @classmethod
    def consent_required(cls, v: bool) -> bool:
        if v is not True:
            raise ValueError("Необходимо согласие с политикой конфиденциальности")
        return v

    @field_validator("lang", mode="before")
    @classmethod
    def lang_whitelist(cls, v):
        if v is None or (isinstance(v, str) and not v.strip()):
            return None
        s = str(v).strip().lower()
        return s if s in _LEAD_LANG_WHITELIST else None

    @field_validator(
        "utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term",
        "fbclid", "gclid", "gbraid", "wbraid", "yclid",
        mode="before",
    )
    @classmethod
    def empty_attribution_to_none(cls, v):
        if v is None or (isinstance(v, str) and not v.strip()):
            return None
        return str(v).strip()

    @model_validator(mode="after")
    def email_or_phone(self):
        if not self.email and not self.phone:
            raise ValueError("Укажите e-mail или телефон")
        return self


class BookingRequest(LeadSubmissionBase):
    procedure: str = Field(..., min_length=1, max_length=300)
    preferred_date: str | None = Field(None, max_length=64)
    departure_date: str | None = Field(None, max_length=64)
    guest_count: int | None = Field(None, ge=1, le=999, description="Approximate number of guests")
    comment: str | None = Field(None, max_length=2000)

    @field_validator("guest_count", mode="before")
    @classmethod
    def guest_count_optional(cls, v):
        if v is None or v == "":
            return None
        return v

    @field_validator("procedure")
    @classmethod
    def procedure_strip(cls, v: str) -> str:
        return v.strip()

    @field_validator("preferred_date", "departure_date", mode="before")
    @classmethod
    def stay_date_iso(cls, v):
        """Даты приходят из <input type="date"> как ГГГГ-ММ-ДД; раньше сервер принимал любой текст."""
        if v is None or (isinstance(v, str) and not v.strip()):
            return None
        text = str(v).strip()
        try:
            parsed = date.fromisoformat(text)
        except ValueError:
            raise ValueError("Дата должна быть в формате ГГГГ-ММ-ДД")
        today = date.today()
        if parsed < today - timedelta(days=_STAY_PAST_DAYS):
            raise ValueError("Дата не может быть в прошлом")
        if parsed > today + timedelta(days=_STAY_FUTURE_DAYS):
            raise ValueError("Дата слишком далеко в будущем")
        return parsed.isoformat()

    @model_validator(mode="after")
    def departure_after_arrival(self):
        if self.preferred_date and self.departure_date and self.departure_date < self.preferred_date:
            raise ValueError("Дата выезда не может быть раньше даты заезда")
        return self
