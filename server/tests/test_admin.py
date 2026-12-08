"""Админка: вход, пароли, права, заметки, выгрузка, настройки."""

from sqlalchemy import text

from app.core.database import SessionLocal, engine
from app.core.security import get_password_hash, verify_password
from app.models import AdminInvitation
from app.services.leads_query import _csv_safe


def _audit_actions():
    with engine.connect() as conn:
        return [r.action for r in conn.execute(text("select action from admin_audit_log order by id"))]


def test_admin_routes_require_auth(client):
    for path in ("/api/leads", "/api/leads/export", "/api/admin/users", "/api/admin/settings", "/api/admin/audit"):
        assert client.get(path).status_code == 401, path


def test_login_case_insensitive_and_failed_logged(client, create_user):
    create_user("alex@example.com", "secret-password-1")
    assert client.post("/api/auth/login", json={"email": "Alex@Example.com", "password": "secret-password-1"}).status_code == 200
    assert client.post("/api/auth/login", json={"email": "alex@example.com", "password": "wrong-password"}).status_code == 401
    assert client.post("/api/auth/login", json={"email": "nobody@example.com", "password": "wrong-password"}).status_code == 401
    assert _audit_actions().count("auth.login_failed") == 2


def test_long_password_works():
    pw = "пароль" * 20  # 240 байт в UTF-8 — больше 72-байтного предела bcrypt
    h = get_password_hash(pw)
    assert verify_password(pw, h)
    assert not verify_password("другой" * 20, h)


def test_change_password_returns_working_token(client, owner):
    r = client.post("/api/auth/change-password", headers=owner, json={"current_password": "owner-password-123", "new_password": "new-password-456"})
    assert r.status_code == 200, r.text
    new_headers = {"Authorization": "Bearer " + r.json()["access_token"]}
    assert client.get("/api/auth/me", headers=new_headers).status_code == 200
    assert client.get("/api/auth/me", headers=owner).status_code == 401  # старый токен отозван


def test_manager_cannot_do_owner_things(client, create_user):
    create_user("manager@example.com", "manager-password-1", role="manager")
    tok = client.post("/api/auth/login", json={"email": "manager@example.com", "password": "manager-password-1"}).json()["access_token"]
    h = {"Authorization": "Bearer " + tok}
    assert client.get("/api/admin/users", headers=h).status_code == 403
    assert client.put("/api/admin/settings", headers=h, json={"lead_notification_emails": ["x@example.com"]}).status_code == 403
    assert client.post("/api/admin/users/invite", headers=h, json={"email": "y@example.com", "role": "owner"}).status_code == 403


def test_notes_limit_and_audit(client, owner):
    client.post("/api/booking", json={"name": "Гость", "phone": "+7 9001234567", "consent": True, "procedure": "Бронирование"})
    lead_id = client.get("/api/leads", headers=owner).json()[0]["id"]
    assert client.post(f"/api/leads/{lead_id}/notes", headers=owner, json={"body": "x" * 10001}).status_code == 422
    r = client.post(f"/api/leads/{lead_id}/notes", headers=owner, json={"body": "Перезвонить завтра"})
    assert r.status_code == 200
    note_id = r.json()["id"]
    assert client.patch(f"/api/leads/{lead_id}/notes/{note_id}", headers=owner, json={"body": "Перезвонить в пятницу"}).status_code == 200
    assert client.delete(f"/api/leads/{lead_id}/notes/{note_id}", headers=owner).status_code == 200
    actions = _audit_actions()
    assert {"note.create", "note.update", "note.delete"} <= set(actions)


def test_export_csv_safe_and_logged(client, owner):
    client.post("/api/booking", json={"name": "Гость", "phone": "+7 9001234567", "consent": True, "procedure": "Бронирование"})
    r = client.get("/api/leads/export", headers=owner)
    assert r.status_code == 200
    assert "Гость" in r.text
    assert "leads.export" in _audit_actions()
    assert _csv_safe('=HYPERLINK("//x.tld/1234567890")').startswith("'=")
    assert _csv_safe("+7 900") == "'+7 900"
    assert _csv_safe("Иван") == "Иван"


def test_settings_saved_with_audit(client, owner):
    r = client.put("/api/admin/settings", headers=owner, json={"lead_notification_emails": ["manager@example.com"]})
    assert r.status_code == 200
    assert client.get("/api/admin/settings", headers=owner).json()["lead_notification_emails"] == ["manager@example.com"]
    assert "settings.update" in _audit_actions()


def test_umami_api_base_restricted(client, owner):
    for base in ("http://api.umami.is/v1", "https://postgres:5432", "https://169.254.169.254/latest", "https://localhost/x"):
        r = client.put("/api/admin/settings/umami", headers=owner, json={"website_id": "w", "api_base": base, "api_key": "k"})
        assert r.status_code == 400, base
    ok = client.put("/api/admin/settings/umami", headers=owner, json={"website_id": "w", "api_base": "https://api.umami.is/v1", "api_key": "secret-key"})
    assert ok.status_code == 200
    # смена адреса без повторного ввода ключа — отказ (ключ не уходит на новый адрес)
    moved = client.put("/api/admin/settings/umami", headers=owner, json={"website_id": "w", "api_base": "https://umami.example.com/api"})
    assert moved.status_code == 400
    test_moved = client.post("/api/admin/settings/umami/test", headers=owner, json={"website_id": "w", "api_base": "https://umami.example.com/api"})
    assert test_moved.status_code == 400


def test_deactivated_owner_invites_revoked(client, owner, create_user):
    second = create_user("second@example.com", "second-password-1")
    tok = client.post("/api/auth/login", json={"email": "second@example.com", "password": "second-password-1"}).json()["access_token"]
    inv = client.post("/api/admin/users/invite", headers={"Authorization": "Bearer " + tok}, json={"email": "new@example.com", "role": "owner"})
    assert inv.status_code == 200, inv.text
    assert client.delete(f"/api/admin/users/{second.id}", headers=owner).status_code == 200
    db = SessionLocal()
    try:
        pending = db.query(AdminInvitation).filter(AdminInvitation.invited_by == second.id, AdminInvitation.accepted_at.is_(None)).count()
    finally:
        db.close()
    assert pending == 0


def test_forgot_password_same_answer(client, create_user):
    create_user("alex@example.com", "secret-password-1")
    a = client.post("/api/auth/forgot-password", json={"email": "alex@example.com"})
    b = client.post("/api/auth/forgot-password", json={"email": "nobody@example.com"})
    assert a.status_code == b.status_code == 200
    assert a.json() == b.json()
