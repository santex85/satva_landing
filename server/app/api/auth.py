from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.rate_limit import limiter
from app.core.security import (
    bump_token_version,
    create_access_token,
    get_password_hash,
    verify_password,
    verify_password_dummy,
)
from app.models import AdminUser
from app.schemas.auth import (
    LoginRequest,
    TokenResponse,
    MeResponse,
    ChangePasswordRequest,
    ForgotPasswordRequest,
    ResetPasswordRequest,
    ResetPreviewResponse,
)
from app.api.deps import get_current_user
from app.services.audit import log_audit
from app.services.email import send_password_reset
from app.services.password_reset import request_password_reset, get_reset_by_token, reset_password

router = APIRouter()


@router.post("/auth/login", response_model=TokenResponse)
@limiter.limit("5/15minutes")
def login(
    request: Request,
    body: LoginRequest,
    db: Session = Depends(get_db),
):
    # E-mail без учёта регистра: приглашения хранят адрес в нижнем регистре, а «Alex@…» при входе не находился.
    email = str(body.email).strip().lower()
    user = (
        db.query(AdminUser)
        .filter(func.lower(AdminUser.email) == email, AdminUser.is_active == True)  # noqa: E712
        .first()
    )
    if not user:
        verify_password_dummy(body.password)
    if not user or not verify_password(body.password, user.password_hash):
        log_audit(db, actor=None, action="auth.login_failed", target_type="user", target_id=str(user.id) if user else None)
        db.commit()
        raise HTTPException(status_code=401, detail="Неверный email или пароль")
    token = create_access_token(subject=str(user.id), token_version=user.token_version or 0)
    log_audit(db, actor=user, action="auth.login", target_type="user", target_id=str(user.id))
    db.commit()
    return TokenResponse(access_token=token)


@router.get("/auth/me", response_model=MeResponse)
def me(user: AdminUser = Depends(get_current_user)):
    return MeResponse(email=user.email, role=user.role)


@router.post("/auth/change-password", response_model=TokenResponse)
def change_password(
    body: ChangePasswordRequest,
    db: Session = Depends(get_db),
    user: AdminUser = Depends(get_current_user),
):
    if not verify_password(body.current_password, user.password_hash):
        raise HTTPException(status_code=400, detail="Неверный текущий пароль")
    if verify_password(body.new_password, user.password_hash):
        raise HTTPException(status_code=400, detail="Новый пароль должен отличаться от текущего")
    user.password_hash = get_password_hash(body.new_password)
    bump_token_version(user)
    log_audit(db, actor=user, action="auth.password_change", target_type="user", target_id=str(user.id))
    db.commit()
    # Старые токены отозваны (bump_token_version) — отдаём новый, иначе панель выкидывала
    # пользователя на вход сразу после «Пароль изменён».
    return TokenResponse(access_token=create_access_token(subject=str(user.id), token_version=user.token_version or 0))


@router.post("/auth/forgot-password")
@limiter.limit("3/15minutes")
def forgot_password(
    request: Request,
    body: ForgotPasswordRequest,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
):
    """Всегда возвращает ok — не раскрываем, зарегистрирован ли email.
    Письмо уходит в фоне: время ответа не зависит от того, есть ли такой адрес."""
    mail = request_password_reset(db, str(body.email))
    db.commit()
    if mail:
        background_tasks.add_task(send_password_reset, **mail)
    return {"ok": True}


@router.get("/auth/password-reset/{token}", response_model=ResetPreviewResponse)
@limiter.limit("10/15minutes")
def preview_password_reset(
    request: Request,
    token: str,
    db: Session = Depends(get_db),
):
    reset = get_reset_by_token(db, token)
    return ResetPreviewResponse(email=reset.user.email)


@router.post("/auth/password-reset/{token}", response_model=TokenResponse)
@limiter.limit("10/15minutes")
def apply_password_reset(
    request: Request,
    token: str,
    body: ResetPasswordRequest,
    db: Session = Depends(get_db),
):
    user, access_token = reset_password(db, token, body.password)
    db.commit()
    return TokenResponse(access_token=access_token)
