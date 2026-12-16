"""Страница сайта у заявки: распознавание адреса, сохранение, письмо, фильтр и выгрузка в админке."""

from sqlalchemy import text

from app.config import settings
from app.core.database import engine
from app.services import email as email_service
from app.services.email import _build_body
from app.services.lead_pages import page_key


def _booking(**over):
    body = {
        "name": "Тест Тестов",
        "phone": "+7 9001234567",
        "consent": True,
        "procedure": "Бронирование номера",
        "source": "popup",
        "lang": "ru",
    }
    body.update(over)
    return body


def test_page_key_recognises_site_pages():
    assert page_key("satvasamui.ru/veg/") == "ru-veg"
    assert page_key("www.satvasamui.ru/veg/index.html") == "ru-veg"
    assert page_key("satvasamui.ru/") == "ru-home"
    assert page_key("satvasamui.ru/hotel") == "ru-hotel"
    assert page_key("satvasamui.ru/partners/") == "ru-partners"
    assert page_key("satvasamui.com/") == "en-home"
    assert page_key("satvasamui.com/veg/") == "en-veg"
    assert page_key("satvasamui.com/partners/") == "en-partners"
    # русские страницы на .com под /ru/ — те же ключи
    assert page_key("satvasamui.com/ru/veg/") == "ru-veg"
    assert page_key("https://satvasamui.com/ru/?utm_source=x") == "ru-home"
    # ключ из справочника принимается как есть
    assert page_key("en-veg") == "en-veg"
    # незнакомый адрес хранится как есть, мусор — отбрасывается
    assert page_key("localhost/veg/") == "localhost/veg/"
    assert page_key("<script>alert(1)</script>") is None
    assert page_key("") is None


def test_booking_saves_page(client):
    r = client.post("/api/booking", json=_booking(page="satvasamui.ru/veg/"))
    assert r.status_code == 200, r.text
    with engine.connect() as conn:
        row = conn.execute(text("select page, payload from leads")).one()
    assert row.page == "ru-veg"
    assert row.payload["page"] == "ru-veg"


def test_booking_without_page_still_works(client):
    assert client.post("/api/booking", json=_booking()).status_code == 200
    with engine.connect() as conn:
        assert conn.execute(text("select page from leads")).scalar() is None


def test_recipes_request_saves_page(client):
    r = client.post("/api/recipes-request", json={"email": "guest@example.com", "consent": True, "lang": "en", "page": "satvasamui.com/veg/"})
    assert r.status_code == 200, r.text
    with engine.connect() as conn:
        assert conn.execute(text("select page from leads")).scalar() == "en-veg"


def test_email_shows_page_first_and_in_subject(monkeypatch):
    payload = {"name": "Анна", "phone": "+7 9001234567", "lang": "ru", "page": "ru-veg", "procedure": "Отель"}
    body = _build_body("procedure_booking", payload, None, "popup")
    first_line = body.splitlines()[0]
    assert first_line == "Страница: Русский сайт — вегетарианский отель (/veg/) — https://satvasamui.ru/veg/"
    assert "Сайт: Русский сайт (RU)" not in body  # страница точнее, язык не дублируем

    sent = {}
    monkeypatch.setattr(settings, "RESEND_API_KEY", "k")
    monkeypatch.setattr(settings, "RESEND_FROM", "hello@example.com")
    monkeypatch.setattr(email_service.resend.Emails, "send", lambda params: sent.update(params))
    email_service.send_lead_notification("procedure_booking", payload, recipients=["m@example.com"])
    assert sent["subject"] == "Новая заявка: RU · вег. отель — Заявка на бронирование"


def test_admin_page_filter_labels_and_export(client, owner):
    client.post("/api/booking", json=_booking(page="satvasamui.ru/veg/"))
    client.post("/api/booking", json=_booking(page="satvasamui.com/", lang="en"))
    client.post("/api/booking", json=_booking())

    pages = client.get("/api/leads/pages", headers=owner).json()
    assert pages[0] == {"key": "ru-home", "label": "RU · йога-тур"}
    assert {"key": "en-veg", "label": "EN · вег. отель"} in pages

    veg = client.get("/api/leads?page=ru-veg", headers=owner)
    assert veg.headers["X-Total-Count"] == "1"
    lead = veg.json()[0]
    assert lead["page_label"] == "RU · вег. отель"
    assert lead["page_url"] == "https://satvasamui.ru/veg/"

    assert client.get("/api/leads?page=none", headers=owner).headers["X-Total-Count"] == "1"
    assert client.get("/api/leads/stats?page=en-home", headers=owner).json()["total"] == 1

    csv_text = client.get("/api/leads/export?page=ru-veg", headers=owner).text
    header, row = csv_text.strip().splitlines()[:2]
    assert "page" in header.split(",")
    assert "RU · вег. отель" in row
