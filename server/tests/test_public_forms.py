"""Публичные формы: /api/booking, /api/recipes-request, IP посетителя, капча, лимиты."""

from datetime import date, timedelta

from sqlalchemy import text
from starlette.requests import Request

from app.core.client_ip import get_client_ip, rate_limit_key
from app.core.database import engine
from app.services.email import _build_body, _CONFIRMATION_FIELD_ORDER
from app.services.tawk import build_tawk_login_payload


def _booking(**over):
    body = {
        "name": "Тест Тестов",
        "phone": "+7 9001234567",
        "consent": True,
        "procedure": "Бронирование номера",
        "source": "landing",
        "lang": "ru",
    }
    body.update(over)
    return body


def _lead_rows():
    with engine.connect() as conn:
        return conn.execute(text("select l.source, l.payload, c.ip_address from leads l join consents c on c.lead_id = l.id")).all()


# ---------- приём заявки ----------

def test_booking_saved(client):
    r = client.post("/api/booking", json=_booking(email="guest@example.com"))
    assert r.status_code == 200, r.text
    rows = _lead_rows()
    assert len(rows) == 1
    assert rows[0].payload["name"] == "Тест Тестов"
    assert rows[0].ip_address == "10.0.0.5"


def test_booking_partner_source(client):
    r = client.post("/api/booking", json=_booking(source="partner-popup"))
    assert r.status_code == 200
    assert _lead_rows()[0].source == "partner-popup"


def test_booking_dates(client):
    today = date.today()
    ok = client.post("/api/booking", json=_booking(preferred_date=str(today + timedelta(days=10)), departure_date=str(today + timedelta(days=15))))
    assert ok.status_code == 200
    reversed_ = client.post("/api/booking", json=_booking(preferred_date=str(today + timedelta(days=10)), departure_date=str(today + timedelta(days=5))))
    assert reversed_.status_code == 422
    assert "раньше даты заезда" in reversed_.text
    past = client.post("/api/booking", json=_booking(preferred_date=str(today - timedelta(days=30)), departure_date=str(today - timedelta(days=25))))
    assert past.status_code == 422
    garbage = client.post("/api/booking", json=_booking(preferred_date="tomorrow lol"))
    assert garbage.status_code == 422
    far = client.post("/api/booking", json=_booking(preferred_date=str(today + timedelta(days=5000))))
    assert far.status_code == 422


def test_booking_names(client):
    for name in ("José García", "Zoë", "O'Neil", "สมชาย", "Анна-Мария"):
        r = client.post("/api/booking", json=_booking(name=name))
        assert r.status_code == 200, (name, r.text)
    for name in ("Ivan123", "<script>", "Иван\nТелефон: +7 999"):
        r = client.post("/api/booking", json=_booking(name=name))
        assert r.status_code == 422, name


def test_booking_validation(client):
    assert client.post("/api/booking", json=_booking(consent=False)).status_code == 422
    assert client.post("/api/booking", json=_booking(phone="+7 900")).status_code == 422
    assert client.post("/api/booking", json=_booking(email="bad@")).status_code == 422
    assert client.post("/api/booking", json=_booking(comment="a" * 2001)).status_code == 422
    assert client.post("/api/booking", json=_booking(guest_count=0)).status_code == 422
    honeypot = client.post("/api/booking", json=_booking(website="http://spam.example"))
    assert honeypot.status_code == 400
    assert _lead_rows() == []


def test_promo_fields_ignored(client):
    r = client.post("/api/booking", json=_booking(promo_id="promo_11th_night_2026q4", promo_optin=True))
    assert r.status_code == 200
    with engine.connect() as conn:
        row = conn.execute(text("select promo_id, promo_optin from leads")).one()
    assert row.promo_id is None and row.promo_optin is False


def test_recipes_request(client):
    assert client.post("/api/recipes-request", json={"consent": True}).status_code == 422
    assert client.post("/api/recipes-request", json={"consent": True, "email": "bad@"}).status_code == 422
    assert client.post("/api/recipes-request", json={"consent": True, "email": "g@example.com"}).status_code == 200
    assert client.post("/api/recipes-request", json={"consent": True, "phone": "+7 9001234567"}).status_code == 200


def test_ad_click_ids_and_visit_saved(client):
    labels = {
        "utm_source": "google", "gclid": "Cj0KCQ-test_1", "gbraid": "0AAAA-gb", "wbraid": "Cj8K-wb", "yclid": "1234567890123",
        "first_page": "satvasamui.ru/veg/", "referrer_host": "www.google.com",
    }
    assert client.post("/api/booking", json=_booking(**labels)).status_code == 200
    recipes = {"consent": True, "email": "g@example.com", **labels}
    assert client.post("/api/recipes-request", json=recipes).status_code == 200
    rows = _lead_rows()
    assert len(rows) == 2
    for row in rows:
        assert {k: row.payload.get(k) for k in labels} == labels
        mail = _build_body("procedure_booking", row.payload, None, row.source)
        assert "Google click ID (gclid): Cj0KCQ-test_1" in mail
        assert "Yandex click ID (yclid): 1234567890123" in mail
        assert "Первая страница визита: satvasamui.ru/veg/" in mail
        assert "Сайт-источник: www.google.com" in mail


def test_bad_visit_values_do_not_break_lead(client):
    r = client.post("/api/booking", json=_booking(first_page="satvasamui.ru/veg/?email=a@b.c", referrer_host="Телефон: +7 999"))
    assert r.status_code == 200
    payload = _lead_rows()[0].payload
    assert payload["first_page"] == "satvasamui.ru/veg/"
    assert "referrer_host" not in payload


def test_removed_endpoints(client):
    for path in ("/api/contact", "/api/package-request", "/api/info-request"):
        assert client.post(path, json={}).status_code in (404, 405), path


# ---------- IP посетителя и лимиты ----------

def _req(headers: dict, client_host: str = "172.18.0.4") -> Request:
    return Request({
        "type": "http",
        "headers": [(k.lower().encode(), v.encode()) for k, v in headers.items()],
        "client": (client_host, 1234),
    })


def test_client_ip_uses_x_real_ip_not_forwarded_for():
    req = _req({"X-Real-IP": "203.0.113.7", "X-Forwarded-For": "8.8.8.8, 203.0.113.7"})
    assert get_client_ip(req) == "203.0.113.7"
    # мусор вместо IP не попадает в базу и не роняет заявку
    assert get_client_ip(_req({"X-Real-IP": "x" * 80}, client_host="not-an-ip")) is None
    assert rate_limit_key(_req({"X-Real-IP": "198.51.100.1"})) != rate_limit_key(_req({"X-Real-IP": "198.51.100.2"}))


def test_long_forwarded_for_does_not_break_lead(client):
    r = client.post("/api/booking", json=_booking(), headers={"X-Forwarded-For": "1" * 300, "X-Real-IP": "garbage" * 20})
    assert r.status_code == 200
    assert _lead_rows()[0].ip_address is None


def test_rate_limit_is_per_visitor(client):
    for i in range(10):
        assert client.post("/api/booking", json=_booking(), headers={"X-Real-IP": "10.0.0.20"}).status_code == 200
    assert client.post("/api/booking", json=_booking(), headers={"X-Real-IP": "10.0.0.20"}).status_code == 429
    # другой посетитель не страдает от чужого лимита
    assert client.post("/api/booking", json=_booking(), headers={"X-Real-IP": "10.0.0.21"}).status_code == 200


# ---------- капча ----------

def test_captcha_not_skipped_for_localhost_host(client, monkeypatch):
    from app.config import settings
    monkeypatch.setattr(settings, "TURNSTILE_SECRET_KEY", "secret")
    monkeypatch.setattr(settings, "TURNSTILE_SITE_KEY", "site")
    r = client.post("/api/booking", json=_booking(), headers={"Host": "localhost"})
    assert r.status_code == 400
    assert "капч" in r.json()["detail"]
    assert _lead_rows() == []


# ---------- письма и чат ----------

def test_notification_comment_cannot_fake_lines():
    body = _build_body("procedure_booking", {"name": "Иван", "phone": "+7 900", "comment": "Привет\nТелефон: +7 999 000-00-00"}, None, "landing")
    lines = body.splitlines()
    assert not any(line.strip().startswith("Телефон: +7 999") for line in lines)


def test_confirmation_email_has_no_comment():
    assert "comment" not in _CONFIRMATION_FIELD_ORDER


def test_tawk_user_id_is_lead_not_email(monkeypatch):
    from app.config import settings
    monkeypatch.setattr(settings, "TAWK_JS_API_KEY", "k")
    payload = build_tawk_login_payload("Иван", "victim@example.com", "+7 9001234567", "abc")
    assert payload.userId == "lead-abc"
    assert build_tawk_login_payload("Иван", "victim@example.com", None, None) is None


def test_health(client):
    r = client.get("/api/health")
    assert r.status_code == 200 and r.json()["db"] == "ok"
