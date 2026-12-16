"""POST /api/recipes-request — короткая заявка с /veg/.

Попап «Рецепты от шеф-повара» под мастер-классом: e-mail или телефон (хотя бы одно),
менеджер добавляет гостя в рассылку рецептов. Автоответ гостю не шлём.

POST /api/info-request (панель «Получить всю информацию») удалён вместе с панелью на /veg/ (12.2026).
"""

from fastapi import APIRouter, BackgroundTasks, Depends, Request
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.rate_limit import limiter
from app.models import LeadType
from app.schemas.contact import ContactResponse
from app.schemas.public_forms import RecipesRequest
from app.services.captcha import verify_turnstile_or_skip
from app.services.lead_submission import submit_lead

router = APIRouter()

RECIPES_REQUEST_LABEL = "Рецепты от шеф-повара"
_ATTRIBUTION_KEYS = ("utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "fbclid")


@router.post("/recipes-request", response_model=ContactResponse)
@limiter.limit("5/minute")
def recipes_request(
    request: Request,
    body: RecipesRequest,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
):
    verify_turnstile_or_skip(request, body.captcha_token)
    payload = {"request": RECIPES_REQUEST_LABEL, "lang": body.lang or "ru"}
    if body.page:
        payload["page"] = body.page
    if body.email:
        payload["email"] = str(body.email)
    if body.phone:
        payload["phone"] = body.phone
    for key in _ATTRIBUTION_KEYS:
        value = getattr(body, key, None)
        if value:
            payload[key] = value
    submit_lead(
        db,
        request,
        LeadType.RECIPES_REQUEST,
        payload,
        body.website,
        source="veg-recipes",
        background_tasks=background_tasks,
        send_confirmation=False,
    )
    return ContactResponse(message="Спасибо! Скоро пришлём первые рецепты от нашего шеф-повара.")
