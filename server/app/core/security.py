from datetime import datetime, timedelta, timezone
from typing import Any

import bcrypt
from jose import JWTError, jwt

from app.config import settings


# bcrypt учитывает только первые 72 байта пароля. Хэш всегда считался от обрезанного пароля,
# а проверка — от полного: в bcrypt 5 длинный пароль (≈37 кириллических символов) давал ошибку 500
# и пользователь не мог войти. Теперь обрезка одинаковая при хэшировании и проверке.
_BCRYPT_MAX_BYTES = 72

# Хэш-заглушка: при входе с несуществующим e-mail всё равно тратим время на bcrypt,
# чтобы по времени ответа нельзя было узнать, какие адреса зарегистрированы.
_DUMMY_HASH = bcrypt.hashpw(b"timing-equalizer", bcrypt.gensalt()).decode("utf-8")


def _pw_bytes(password: str) -> bytes:
    return password.encode("utf-8")[:_BCRYPT_MAX_BYTES]


def verify_password(plain_password: str, hashed_password: str) -> bool:
    try:
        return bcrypt.checkpw(_pw_bytes(plain_password), hashed_password.encode("utf-8"))
    except ValueError:
        return False


def verify_password_dummy(plain_password: str) -> None:
    """Та же работа, что и verify_password, для несуществующего пользователя."""
    verify_password(plain_password, _DUMMY_HASH)


def get_password_hash(password: str) -> str:
    return bcrypt.hashpw(_pw_bytes(password), bcrypt.gensalt()).decode("utf-8")


def create_access_token(
    subject: str | Any,
    token_version: int = 0,
    expires_delta: timedelta | None = None,
) -> str:
    now = datetime.now(timezone.utc)
    if expires_delta:
        expire = now + expires_delta
    else:
        expire = now + timedelta(minutes=settings.JWT_EXPIRE_MINUTES)
    to_encode = {"exp": expire, "sub": str(subject), "tv": token_version}
    return jwt.encode(to_encode, settings.JWT_SECRET, algorithm=settings.JWT_ALGORITHM)


def decode_access_token(token: str) -> dict | None:
    try:
        payload = jwt.decode(token, settings.JWT_SECRET, algorithms=[settings.JWT_ALGORITHM])
        sub = payload.get("sub")
        if not sub:
            return None
        tv = payload.get("tv", 0)
        return {"sub": str(sub), "tv": int(tv)}
    except (JWTError, ValueError, TypeError):
        return None


def bump_token_version(user) -> None:
    user.token_version = (user.token_version or 0) + 1
