"""Номер заявки (lead_ref = meta_event_id) и метки рекламы: письмо, поиск, фильтр по кампании, CSV."""

import csv
import io

from app.services.email import _build_body, _build_confirmation_text

REF = "3f2b8c1e-0000-4000-8000-0123456789ab"


def _booking(**over):
    body = {
        "name": "Тест Тестов",
        "phone": "+7 9001234567",
        "consent": True,
        "procedure": "Бронирование номера",
        "source": "popup",
        "lang": "ru",
        "page": "satvasamui.ru/veg/",
    }
    body.update(over)
    return body


def _total(client, headers, **params):
    r = client.get("/api/leads", headers=headers, params=params)
    assert r.status_code == 200, r.text
    return int(r.headers["X-Total-Count"])


def test_ref_is_in_manager_email_but_not_in_guest_email():
    payload = {"name": "Анна", "phone": "+7 9001234567", "lang": "ru", "meta_event_id": REF}
    assert f"Номер заявки (lead_ref): {REF}" in _build_body("procedure_booking", payload, None, "popup")
    assert REF not in _build_confirmation_text(payload, "ru")


def test_lead_is_found_by_whole_ref_only(client, owner):
    client.post("/api/booking", json=_booking(meta_event_id=REF))
    client.post("/api/booking", json=_booking(meta_event_id="other-ref"))
    found = client.get("/api/leads", headers=owner, params={"q": f" {REF} "}).json()
    assert [x["payload"]["meta_event_id"] for x in found] == [REF]
    # часть номера не ищем: «0123456789» — похоже на телефон, чужая заявка мешала бы поиску
    assert _total(client, owner, q="0123456789") == 0


def test_campaign_filter_options_and_stats(client, owner):
    client.post("/api/booking", json=_booking(utm_campaign="veg_dec26"))
    client.post("/api/booking", json=_booking(utm_campaign="veg_dec26"))
    client.post("/api/booking", json=_booking(utm_campaign="ru_expats"))
    client.post("/api/booking", json=_booking())

    assert client.get("/api/leads/campaigns").status_code == 401
    assert client.get("/api/leads/campaigns", headers=owner).json() == ["ru_expats", "veg_dec26"]

    assert _total(client, owner, campaign="veg_dec26") == 2
    assert _total(client, owner, campaign="__none__") == 1
    assert _total(client, owner, campaign="veg") == 0  # совпадение целиком
    assert _total(client, owner) == 4
    stats = client.get("/api/leads/stats", headers=owner, params={"campaign": "veg_dec26"}).json()
    assert stats["total"] == 2 and stats["today"] == 2


def test_csv_has_ref_and_utm(client, owner):
    utm = {"utm_source": "meta", "utm_medium": "paid", "utm_campaign": "veg_dec26", "utm_content": "beach_v2", "utm_term": "=term"}
    client.post("/api/booking", json=_booking(meta_event_id=REF, **utm))
    client.post("/api/booking", json=_booking(utm_campaign="ru_expats"))
    text = client.get("/api/leads/export", headers=owner, params={"campaign": "veg_dec26"}).text
    rows = list(csv.DictReader(io.StringIO(text)))
    assert len(rows) == 1
    assert rows[0]["lead_ref"] == REF
    assert {k: rows[0][k] for k in utm} == {**utm, "utm_term": "'=term"}  # формула обезврежена
    assert rows[0]["source"] == "popup"  # прежние колонки на месте
