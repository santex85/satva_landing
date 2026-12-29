"""Своя статистика: приём событий, обезличивание, визиты, закрытая выдача."""

import json
import logging
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import text

from app.api import site_stats as api
from app.config import settings
from app.core.database import SessionLocal, engine
from app.services import geo_city
from app.services.site_stats import record_event
from app.services.user_agent import is_bot, parse_user_agent

ORIGIN = "https://satvasamui.ru"
UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22B83 Instagram 360.0.0"
KEY = "k" * 64
SATO = {"X-Real-IP": "95.111.193.144", "Authorization": "Bearer " + KEY}


@pytest.fixture(autouse=True)
def stats_key(monkeypatch):
    monkeypatch.setattr(settings, "STATS_API_KEY", KEY)
    monkeypatch.setattr(settings, "STATS_ORIGINS", "https://satvasamui.com,https://satvasamui.ru")


def send(client, name="pageview", ip="10.0.0.5", ua=UA, origin=ORIGIN, **fields):
    headers = {"X-Real-IP": ip, "User-Agent": ua, "Content-Type": "text/plain;charset=UTF-8"}
    if origin:
        headers["Origin"] = origin
    return client.post("/api/collect", content=json.dumps({"name": name, "path": "/veg/", **fields}), headers=headers)


def events(client, **params):
    r = client.get("/api/stats/events", params=params, headers=SATO)
    assert r.status_code == 200, r.text
    return r.json()


def test_event_has_all_fields(client, monkeypatch):
    monkeypatch.setattr(geo_city, "lookup", lambda ip: ("KZ", "Almaty"))
    assert send(client, path="/veg/?fbclid=SECRET#x", referrer="https://www.instagram.com/p/1?igsh=2", utm_source="meta",
                utm_campaign="c" * 300, ad_click="meta", lang="ru").status_code == 204
    out = events(client)
    e = out["events"][0]
    assert datetime.strptime(e.pop("at"), "%Y-%m-%dT%H:%M:%SZ")
    assert len(e.pop("visitor")) == 32 and len(e.pop("visit")) == 32
    assert e == {
        "id": 1, "name": "pageview", "host": "satvasamui.ru", "path": "/veg/", "referrer": "instagram.com",
        "utm_source": "meta", "utm_medium": "", "utm_campaign": "c" * 100, "utm_content": "", "utm_term": "",
        "ad_click": "meta", "country": "KZ", "city": "Almaty", "device": "mobile", "os": "iOS",
        "browser": "Instagram", "lang": "ru", "test": False, "data": {},
    }
    assert out["last_id"] == 1 and out["more"] is False


def test_unknown_fields_and_personal_data_are_not_stored(client, caplog):
    caplog.set_level(logging.INFO)
    send(client, "lead-submit", ip="203.0.113.77", fbclid="CLICKID", utm_content="guest@example.com",
         data={"lead_ref": "r1", "phone": "+79990001122", "name": "Ivan", "source": "guest@example.com", "form": {"a": 1}})
    with engine.connect() as c:
        dump = str(c.execute(text("SELECT to_jsonb(e) FROM site_events e")).all())
    for secret in ("203.0.113.77", "CLICKID", "example.com", "79990001122", "Ivan", "AppleWebKit"):
        assert secret not in dump
    assert events(client)["events"][0]["data"] == {"lead_ref": "r1", "source": ""}
    collect_logs = [r for r in caplog.records if getattr(r, "path", "") == "/api/collect"]
    assert collect_logs and all(r.ip is None for r in collect_logs)


def test_rejects_foreign_origin_unknown_event_and_big_body(client):
    assert send(client, origin="https://evil.example").status_code == 403
    assert send(client, origin=None).status_code == 403
    assert send(client, "hack").status_code == 422
    assert send(client, path="/" + "x" * 5000).status_code == 413
    bad = {"Origin": ORIGIN, "User-Agent": UA}
    for body in (b"", b"[]", b"{", b"\xff", b"[" * 4000):
        assert client.post("/api/collect", content=body, headers=bad).status_code == 422
    assert events(client)["events"] == []


def test_odd_values_do_not_break_storage(client):
    assert send(client, path="nope\u0000", data={"active_s": 1}).status_code == 204
    for raw in (
        '{"name":"page-leave","path":"/a\\u0000","data":{"active_s":NaN}}',
        '{"name":"nav-click","path":"/b","data":{"to":"x\\u0000\\ud800"}}',
    ):
        r = client.post("/api/collect", content=raw, headers={"Origin": ORIGIN, "User-Agent": UA})
        assert r.status_code == 204
    stored = [(e["path"], e["data"]) for e in events(client)["events"]]
    assert stored == [("/", {}), ("/a", {}), ("/b", {"to": "x"})]


def test_collect_limit_is_per_visitor(client, caplog):
    codes = [send(client, ip="203.0.113.9").status_code for _ in range(61)]
    assert codes == [204] * 60 + [429]
    assert send(client, ip="203.0.113.10").status_code == 204
    assert "203.0.113.9" not in caplog.text


def test_bots_and_test_visits(client):
    assert send(client, ua="Mozilla/5.0 (compatible; Googlebot/2.1)").status_code == 204
    assert send(client, ua="").status_code == 204
    send(client, utm_source="test")
    assert [e["test"] for e in events(client)["events"]] == [True]


def test_visit_and_visitor_codes():
    now = datetime(2026, 12, 29, 10, 0, tzinfo=timezone.utc)

    def rec(minutes, ip="1.1.1.1"):
        with SessionLocal() as db:
            e = record_event(db, ip=ip, user_agent=UA, now=now + timedelta(minutes=minutes), name="pageview", host="h", path="/")
            return e.visitor, e.visit

    first, second, late, other = rec(0), rec(29), rec(59), rec(60, "2.2.2.2")
    assert first == second
    assert late[0] == first[0] and late[1] != first[1]
    assert other[0] != first[0]
    assert rec(24 * 60)[0] != first[0]  # новые сутки — новая соль
    with engine.connect() as c:
        assert c.execute(text("SELECT day::text FROM site_stats_salt")).scalars().all() == ["2026-12-30"]
    rec(60 * 24 * 420)  # через 14 месяцев старое удалено
    with engine.connect() as c:
        assert c.execute(text("SELECT count(*) FROM site_events")).scalar() == 1


def test_ids_appear_in_order_under_parallel_writes():
    seen = []

    def rec(i):
        with SessionLocal() as db:
            record_event(db, ip=str(i), user_agent=UA, name="pageview", host="h", path="/")
        with engine.connect() as c:
            seen.append(c.execute(text("SELECT max(id), count(*) FROM site_events")).one())

    with ThreadPoolExecutor(8) as pool:
        list(pool.map(rec, range(60)))
    # Виден номер N — значит, видны и все N записей до него
    assert all(top == count for top, count in seen)


def test_paging(client):
    for _ in range(3):
        send(client)
    page = events(client, limit=2)
    assert [e["id"] for e in page["events"]] == [1, 2] and page["last_id"] == 2 and page["more"] is True
    page = events(client, after=2, limit=1)
    assert [e["id"] for e in page["events"]] == [3] and page["more"] is False
    assert events(client, after=3) == {"events": [], "last_id": 3, "more": False}


def test_stats_access(client, monkeypatch):
    def get(**headers):
        return client.get("/api/stats/events?after=zzz", headers={**SATO, **headers})

    assert get().status_code == 422
    denied = [
        get(Authorization=""), get(Authorization="Bearer wrong"), get(Authorization="Basic " + KEY),
        get(**{"X-Real-IP": "10.0.0.5"}), get(**{"X-Real-IP": "10.0.0.5", "X-Forwarded-For": "95.111.193.144"}),
    ]
    monkeypatch.setattr(settings, "STATS_API_KEY", "")
    denied.append(get(Authorization="Bearer "))
    for r in denied:
        assert r.status_code == 401 and r.json() == {"detail": "Unauthorized"}
        assert r.headers["cache-control"] == "no-store"


def test_stats_no_cors_read_only_and_limit(client):
    h = {**SATO, "Origin": "http://localhost"}
    ok = client.get("/api/stats/events", headers=h)
    assert ok.status_code == 200 and not any(k.startswith("access-control") for k in ok.headers)
    assert ok.headers["cache-control"] == "no-store"
    assert client.options("/api/stats/events", headers={**h, "Access-Control-Request-Method": "GET"}).status_code == 405
    assert client.post("/api/stats/events", headers=h).status_code == 405
    codes = [client.get("/api/stats/events", headers=h).status_code for _ in range(30)]
    assert codes == [200] * 29 + [429]


def test_storage_failure_is_quiet(client, monkeypatch, caplog):
    def boom(*_a):
        raise RuntimeError("secret row")

    monkeypatch.setattr(api, "_store", boom)
    assert send(client).status_code == 503
    assert "secret row" not in caplog.text


@pytest.mark.parametrize("ua,expected", [
    (UA, ("mobile", "iOS", "Instagram")),
    ("Mozilla/5.0 (Linux; Android 14; SM-S911B) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/490.0]", ("mobile", "Android", "Facebook")),
    ("Mozilla/5.0 (Linux; Android 13; SM-X200) AppleWebKit/537.36 Chrome/131.0 Safari/537.36", ("tablet", "Android", "Chrome")),
    ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0 YaBrowser/24.12 Safari/537.36", ("desktop", "Windows", "Yandex")),
    ("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.1 Safari/605.1.15", ("desktop", "macOS", "Safari")),
])
def test_user_agent(ua, expected):
    assert not is_bot(ua)
    assert tuple(parse_user_agent(ua).values()) == expected


def test_cubot_phone_is_not_a_bot():
    assert not is_bot("Mozilla/5.0 (Linux; Android 11; CUBOT_X30) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36")
    assert is_bot("Mozilla/5.0 HeadlessChrome/120.0") and is_bot("AdsBot-Google (+http://www.google.com/adsbot.html)")
