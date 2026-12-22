import csv
import io
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

from sqlalchemy import and_, case, literal, or_, func, not_, select
from sqlalchemy.orm import Query, Session

from app.models import Lead, Consent
from app.services.lead_pages import LEAD_PAGES, page_short_label
from app.services.lead_lang import effective_lang

WEB_FORM_SOURCES = frozenset({
    "landing", "popup", "footer", "yoga-bridge",
    "partner-landing", "partner-popup",
})

# Каналы лендинга для фильтра в админке (site=ru|en|partner).
SITE_CHANNEL_RU = "ru"
SITE_CHANNEL_EN = "en"
SITE_CHANNEL_PARTNER = "partner"
VALID_SITE_CHANNELS = frozenset({SITE_CHANNEL_RU, SITE_CHANNEL_EN, SITE_CHANNEL_PARTNER})

# «Сегодня» и разбивка по дням — по времени отеля (Самуи, UTC+7), а не по UTC:
# раньше «сегодня» начиналось в 07:00 по местному времени.
HOTEL_TZ_NAME = "Asia/Bangkok"
HOTEL_TZ = ZoneInfo(HOTEL_TZ_NAME)

# Ячейки, которые Excel/Sheets воспринимают как формулу (=HYPERLINK(...) в телефоне или e-mail).
_CSV_FORMULA_PREFIXES = ("=", "+", "-", "@", "\t", "\r")


# Значение фильтра «Кампания» для заявок без utm_campaign.
CAMPAIGN_NONE = "__none__"
_CSV_UTM_KEYS = ("utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term")


def _csv_safe(value) -> str:
    text = "" if value is None else str(value)
    if text.startswith(_CSV_FORMULA_PREFIXES):
        return "'" + text
    return text


def _partner_lead_clause():
    """Заявки с сайтов партнёров (префикс source или payload.site)."""
    return or_(
        Lead.source.ilike("partner%"),
        Lead.payload["site"].astext == SITE_CHANNEL_PARTNER,
    )


def _non_partner_clause():
    """Исключить партнёрские заявки (NULL-safe: NOT (A OR B) ломается на NULL)."""
    site = Lead.payload["site"].astext
    return and_(
        or_(Lead.source.is_(None), not_(Lead.source.ilike("partner%"))),
        or_(site.is_(None), site != SITE_CHANNEL_PARTNER),
    )


def _consent_referer_subquery():
    return (
        select(Consent.referer)
        .where(Consent.lead_id == Lead.id)
        .order_by(Consent.id.asc())
        .limit(1)
        .scalar_subquery()
    )


def _effective_lang_expr():
    """payload.lang или эвристика по Referer (старые заявки)."""
    stored = Lead.payload["lang"].astext
    referer = _consent_referer_subquery()
    return case(
        (stored.in_(("en", "ru")), stored),
        (referer.ilike("%/ru/%"), literal("ru")),
        (
            or_(
                referer.ilike("%satvasamui.ru%"),
                referer.ilike("%www.satvasamui.ru%"),
            ),
            literal("ru"),
        ),
        (
            or_(
                referer.op("~*")(r"satvasamui\.(com|site)/?($|[?#])"),
                referer.ilike("%www.satvasamui.com%"),
            ),
            literal("en"),
        ),
        else_=literal("ru"),
    )


def apply_site_channel_filter(q: Query, site_channel: str | None) -> Query:
    if not site_channel or site_channel not in VALID_SITE_CHANNELS:
        return q
    partner = _partner_lead_clause()
    if site_channel == SITE_CHANNEL_PARTNER:
        return q.filter(partner)
    eff = _effective_lang_expr()
    non_partner = _non_partner_clause()
    if site_channel == SITE_CHANNEL_EN:
        return q.filter(eff == literal("en"), non_partner)
    return q.filter(eff == literal("ru"), non_partner)


def apply_lead_filters(
    q: Query,
    *,
    type_filter: str | None = None,
    status: str | None = None,
    archived: bool | None = False,
    created_after: datetime | None = None,
    created_before: datetime | None = None,
    q_text: str | None = None,
    source_in: frozenset[str] | list[str] | None = None,
    site_channel: str | None = None,
    page: str | None = None,
    campaign: str | None = None,
) -> Query:
    if type_filter:
        q = q.filter(Lead.type == type_filter)
    if status:
        q = q.filter(Lead.status == status)
    if archived is None:
        pass
    elif archived:
        q = q.filter(Lead.archived_at.isnot(None))
    else:
        q = q.filter(Lead.archived_at.is_(None))
    if created_after is not None:
        q = q.filter(Lead.created_at >= created_after)
    if created_before is not None:
        q = q.filter(Lead.created_at <= created_before)
    if q_text:
        text = q_text.strip()
        pattern = f"%{text}%"
        q = q.filter(
            or_(
                Lead.payload["name"].astext.ilike(pattern),
                Lead.payload["phone"].astext.ilike(pattern),
                Lead.payload["email"].astext.ilike(pattern),
                # Номер заявки (lead_ref) — только целиком: часть номера совпадала бы с цифрами телефона
                Lead.payload["meta_event_id"].astext == text,
            )
        )
    if source_in:
        q = q.filter(Lead.source.in_(list(source_in)))
    q = apply_site_channel_filter(q, site_channel)
    q = apply_page_filter(q, page)
    q = apply_campaign_filter(q, campaign)
    return q


def apply_page_filter(q: Query, page: str | None) -> Query:
    """page: ключ страницы, «none» — страница не определена, «other» — адрес не из справочника."""
    if not page:
        return q
    if page == "none":
        return q.filter(Lead.page.is_(None))
    if page == "other":
        return q.filter(Lead.page.isnot(None), Lead.page.notin_(list(LEAD_PAGES)))
    return q.filter(Lead.page == page)


def apply_campaign_filter(q: Query, campaign: str | None) -> Query:
    """campaign: значение utm_campaign целиком или CAMPAIGN_NONE — заявки без метки кампании."""
    if not campaign:
        return q
    stored = Lead.payload["utm_campaign"].astext
    if campaign == CAMPAIGN_NONE:
        return q.filter(stored.is_(None))
    return q.filter(stored == campaign)


def campaigns_for_filter(db: Session, limit: int = 200) -> list[str]:
    """Кампании из заявок для фильтра в админке: сначала те, по которым заявка была недавно."""
    campaign = Lead.payload["utm_campaign"].astext.label("campaign")
    rows = (
        db.query(campaign)
        .filter(Lead.payload["utm_campaign"].astext.isnot(None))
        .group_by(campaign)
        .order_by(func.max(Lead.created_at).desc())
        .limit(limit)
        .all()
    )
    return [row.campaign for row in rows]


def count_leads(db: Session, **filters) -> int:
    q = db.query(func.count(Lead.id))
    q = apply_lead_filters(q, **filters)
    return int(q.scalar() or 0)


def leads_to_csv(leads: list[Lead]) -> str:
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow([
        "created_at", "type", "status", "site", "page", "name", "phone", "email",
        "preferred_date", "departure_date", "procedure", "source",
        "lead_ref", *_CSV_UTM_KEYS,
    ])
    for lead in leads:
        payload = lead.payload or {}
        writer.writerow([_csv_safe(v) for v in (
            lead.created_at.isoformat() if lead.created_at else "",
            lead.type,
            lead.status,
            lead_site_channel_label(lead),
            page_short_label(lead.page) if lead.page else "",
            payload.get("name", ""),
            payload.get("phone", ""),
            payload.get("email", ""),
            payload.get("preferred_date", ""),
            payload.get("departure_date", ""),
            payload.get("procedure", ""),
            lead.source or "",
            payload.get("meta_event_id", ""),
            *(payload.get(key, "") for key in _CSV_UTM_KEYS),
        )])
    return output.getvalue()


def lead_site_channel_label(lead: Lead, referer: str | None = None) -> str:
    src = (lead.source or "").lower()
    if src.startswith("partner") or (lead.payload or {}).get("site") == SITE_CHANNEL_PARTNER:
        return "partner"
    if not referer and getattr(lead, "consents", None):
        consents = lead.consents or []
        if consents:
            referer = consents[0].referer
    return effective_lang(lead.payload, referer)


def get_lead_stats(
    db: Session,
    *,
    archived: bool = False,
    type_filter: str | None = None,
    created_after: datetime | None = None,
    created_before: datetime | None = None,
    q_text: str | None = None,
    site_channel: str | None = None,
    page: str | None = None,
    campaign: str | None = None,
) -> dict:
    base_filters = {
        "archived": archived,
        "type_filter": type_filter,
        "created_after": created_after,
        "created_before": created_before,
        "q_text": q_text,
        "site_channel": site_channel,
        "page": page,
        "campaign": campaign,
    }
    lead_count = func.count(Lead.id).label("lead_count")
    status_rows = (
        apply_lead_filters(db.query(Lead.status, lead_count), **base_filters)
        .group_by(Lead.status)
        .all()
    )
    by_status = {row.status: int(row.lead_count) for row in status_rows}
    today_start = datetime.now(HOTEL_TZ).replace(hour=0, minute=0, second=0, microsecond=0).astimezone(timezone.utc)
    today_count = count_leads(
        db,
        archived=archived,
        type_filter=type_filter,
        created_after=today_start,
        created_before=None,
        q_text=q_text,
        site_channel=site_channel,
        page=page,
        campaign=campaign,
    )
    total = sum(by_status.values())
    return {
        "by_status": by_status,
        "today": today_count,
        "total": total,
    }


def get_leads_by_day(db: Session, start: datetime, end: datetime) -> list[dict]:
    day = func.date_trunc("day", func.timezone(HOTEL_TZ_NAME, Lead.created_at))
    rows = (
        db.query(day.label("day"), func.count(Lead.id).label("lead_count"))
        .filter(Lead.created_at >= start, Lead.created_at <= end)
        .group_by(day)
        .order_by(day.asc())
        .all()
    )
    return [{"date": row.day.date().isoformat(), "count": int(row.lead_count)} for row in rows]
