"""Тесты API на отдельной тестовой базе.

Запуск (из корня репозитория, при поднятом `docker compose -p satva-local up -d`):

    docker exec satva-local-postgres-1 psql -U postgres -c "create database satva_test"   # один раз
    docker compose -p satva-local run --rm -v "$PWD/server:/app" \
        -e DATABASE_URL=postgresql://postgres:postgres@postgres:5432/satva_test \
        --entrypoint sh app -c "alembic upgrade head && pip install -q pytest && pytest -q"

Внешние сервисы выключены: без ключей Resend/Meta/Tawk/Turnstile письма и события не отправляются,
а IP в запросах только частные — геолокация (ip-api.com) их пропускает.
"""

import os

os.environ.setdefault("DATABASE_URL", "postgresql://postgres:postgres@postgres:5432/satva_test")
for key in ("RESEND_API_KEY", "META_CAPI_TOKEN", "TAWK_JS_API_KEY", "TURNSTILE_SECRET_KEY", "TURNSTILE_SITE_KEY", "UMAMI_API_KEY", "STATS_API_KEY"):
    os.environ[key] = ""
os.environ["DEBUG"] = "false"
os.environ["JWT_SECRET"] = "test-secret-" + "x" * 40

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import text  # noqa: E402

from app.core.database import SessionLocal, engine  # noqa: E402
from app.core.rate_limit import limiter  # noqa: E402
from app.core.security import get_password_hash  # noqa: E402
from app.main import app  # noqa: E402
from app.models import AdminUser  # noqa: E402

assert "satva_test" in str(engine.url), "Тесты запускаются только на тестовой базе satva_test"

_TABLES = "leads, consents, lead_notes, admin_users, admin_invitations, admin_password_resets, admin_audit_log, app_settings, site_events, site_stats_salt"


@pytest.fixture(autouse=True)
def clean_db():
    with engine.begin() as conn:
        conn.execute(text(f"TRUNCATE {_TABLES} RESTART IDENTITY CASCADE"))
    limiter.reset()
    yield


@pytest.fixture
def client():
    return TestClient(app, headers={"X-Real-IP": "10.0.0.5"})


def _create_user(email: str, password: str, role: str = "owner") -> AdminUser:
    db = SessionLocal()
    try:
        user = AdminUser(email=email, password_hash=get_password_hash(password), role=role)
        db.add(user)
        db.commit()
        db.refresh(user)
        return user
    finally:
        db.close()


@pytest.fixture
def owner(client):
    _create_user("owner@example.com", "owner-password-123")
    r = client.post("/api/auth/login", json={"email": "owner@example.com", "password": "owner-password-123"})
    assert r.status_code == 200, r.text
    return {"Authorization": "Bearer " + r.json()["access_token"]}


@pytest.fixture
def create_user():
    return _create_user
