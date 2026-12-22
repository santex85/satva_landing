"""Серверное событие «Лид» в Meta (CAPI): fbc и fbp из куки пикселя, адрес страницы заявки."""

import pytest

from app.config import settings
from app.services import meta_capi


def _booking(**over):
    body = {
        "name": "Тест Тестов",
        "phone": "+7 9001234567",
        "consent": True,
        "procedure": "Бронирование номера",
        "source": "popup",
        "lang": "ru",
        "meta_event_id": "evt-1",
        "page": "satvasamui.ru/veg/",
    }
    body.update(over)
    return body


def _capture(monkeypatch):
    sent = []
    monkeypatch.setattr(settings, "META_PIXEL_ID", "123")
    monkeypatch.setattr(settings, "META_CAPI_TOKEN", "token")

    class FakeResponse:
        status_code = 200
        text = "{}"

    class FakeClient:
        def __init__(self, *a, **k):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *a):
            return False

        def post(self, url, params=None, json=None):
            sent.append(json)
            return FakeResponse()

    monkeypatch.setattr(meta_capi.httpx, "Client", FakeClient)
    return sent


def test_lead_event_carries_fbc_fbp_and_page_url(client, monkeypatch):
    sent = _capture(monkeypatch)
    r = client.post("/api/booking", json=_booking(
        fbc="fb.1.1765900000000.IwAR0abc_DEF-123",
        fbp="fb.1.1765900000000.1234567890",
        fbclid="other-click-id",
    ))
    assert r.status_code == 200, r.text
    event = sent[0]["data"][0]
    assert event["user_data"]["fbc"] == "fb.1.1765900000000.IwAR0abc_DEF-123"  # кука важнее fbclid
    assert event["user_data"]["fbp"] == "fb.1.1765900000000.1234567890"
    assert event["event_source_url"] == "https://satvasamui.ru/veg/"


def test_bad_meta_cookies_are_dropped(client, monkeypatch):
    sent = _capture(monkeypatch)
    r = client.post("/api/booking", json=_booking(fbc="<script>", fbp="fb.1.x.y", fbclid="clk123"))
    assert r.status_code == 200, r.text
    user = sent[0]["data"][0]["user_data"]
    assert user["fbc"].startswith("fb.1.") and user["fbc"].endswith(".clk123")  # собран из fbclid
    assert "fbp" not in user


def test_meta_ids_are_not_stored_in_the_lead(client, owner, monkeypatch):
    _capture(monkeypatch)
    client.post("/api/booking", json=_booking(fbc="fb.1.1765900000000.abc", fbp="fb.1.1765900000000.42"))
    payload = client.get("/api/leads", headers=owner).json()[0]["payload"]
    assert "fbc" not in payload and "fbp" not in payload


def test_no_lead_event_after_marketing_opt_out(client, owner, monkeypatch):
    sent = _capture(monkeypatch)
    r = client.post("/api/booking", json=_booking(marketing_opt_out=True, fbclid="click-1"))
    assert r.status_code == 200, r.text
    assert sent == []  # событие «Лид» в Meta не ушло
    leads = client.get("/api/leads", headers=owner).json()
    assert len(leads) == 1 and leads[0]["payload"]["fbclid"] == "click-1"  # а заявка сохранена как обычно
    assert leads[0]["payload"]["meta_event_id"] == "evt-1"  # номер заявки есть и после отказа


@pytest.mark.parametrize("page", ["localhost/veg/", "127.0.0.1/", "203.0.113.7/ru/veg/", "satvasamui.ru.example.com/veg/"])
def test_no_lead_event_from_foreign_host(client, owner, monkeypatch, page):
    sent = _capture(monkeypatch)
    r = client.post("/api/booking", json=_booking(page=page), headers={"Origin": "https://satvasamui.com"})
    assert r.status_code == 200, r.text
    assert sent == []  # тестовая заявка в Meta не ушла
    assert len(client.get("/api/leads", headers=owner).json()) == 1  # но сохранена как обычно


@pytest.mark.parametrize(
    "headers, expected",
    [
        ({"Origin": "https://www.satvasamui.ru"}, 1),
        ({"Referer": "https://satvasamui.com/veg/?utm_source=x"}, 1),
        ({"Origin": "http://localhost:8765"}, 0),
        ({}, 0),
    ],
)
def test_lead_event_without_page_depends_on_origin(client, monkeypatch, headers, expected):
    sent = _capture(monkeypatch)
    r = client.post("/api/booking", json=_booking(page=None), headers=headers)
    assert r.status_code == 200, r.text
    assert len(sent) == expected


def test_recipes_request_sends_no_lead_event(client, monkeypatch):
    sent = _capture(monkeypatch)
    r = client.post("/api/recipes-request", json={"email": "guest@example.com", "consent": True, "page": "satvasamui.ru/veg/"})
    assert r.status_code == 200, r.text
    assert sent == []
