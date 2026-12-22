import logging

from fastapi import APIRouter, BackgroundTasks, Depends, Request
from sqlalchemy.orm import Session

from app.core.client_ip import get_client_ip
from app.core.database import get_db
from app.core.rate_limit import limiter
from app.models import LeadType
from app.schemas.contact import ContactResponse
from app.schemas.public_forms import ATTRIBUTION_KEYS, BookingRequest
from app.services.captcha import verify_turnstile_or_skip
from app.services.lead_pages import is_live_site, page_url
from app.services.lead_submission import submit_lead
from app.services.meta_capi import send_meta_lead_event
from app.services.tawk import contact_response_with_tawk

logger = logging.getLogger(__name__)

router = APIRouter()


@router.post("/booking", response_model=ContactResponse)
@limiter.limit("10/minute")
def booking(
    request: Request,
    body: BookingRequest,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
):
    verify_turnstile_or_skip(request, body.captcha_token)
    payload = {
        "name": body.name,
        "phone": body.phone,
        "procedure": body.procedure,
        "preferred_date": body.preferred_date,
        "departure_date": body.departure_date,
        "guest_count": body.guest_count,
        "comment": body.comment,
    }
    if body.email:
        payload["email"] = body.email
    payload["lang"] = body.lang or "ru"
    if body.page:
        payload["page"] = body.page
    for key in ATTRIBUTION_KEYS:
        value = getattr(body, key, None)
        if value:
            payload[key] = value
    if body.meta_event_id:
        payload["meta_event_id"] = body.meta_event_id

    lead = submit_lead(
        db,
        request,
        LeadType.PROCEDURE_BOOKING,
        payload,
        body.website,
        source=body.source,
        background_tasks=background_tasks,
    )

    # После отказа от маркетинговых cookie заявка в Meta не уходит (политика, раздел 8).
    # Заявки с локальной копии и других чужих адресов — тесты, их Meta тоже не считает.
    from_live_site = is_live_site(body.page, request.headers.get("origin") or request.headers.get("referer"))
    if body.meta_event_id and not body.marketing_opt_out and from_live_site:
        background_tasks.add_task(
            send_meta_lead_event,
            event_id=body.meta_event_id,
            # С .ru Referer приходит без пути (запрос на .com) — точнее адрес страницы заявки
            event_source_url=page_url(body.page) or request.headers.get("referer"),
            client_ip=get_client_ip(request),
            user_agent=request.headers.get("user-agent"),
            email=str(body.email) if body.email else None,
            phone=body.phone,
            fbclid=body.fbclid,
            fbc=body.fbc,
            fbp=body.fbp,
            event_time=lead.created_at,
        )

    return contact_response_with_tawk(body.name, body.email, body.phone, lead_id=str(lead.id))
