"""Password reset with an emailed 6-digit code (FR-05).

    1. POST /auth/password/forgot {email}
       -> the same answer whether or not the email exists (nobody can use it to find accounts)
       -> if it exists: older codes stop working, a new code is emailed, only its HMAC is stored
    2. POST /auth/password/reset {email, code, new_password}
       -> wrong code: attempts + 1; after 5 wrong tries the code is dead
       -> right code: new password, code used up, logged out everywhere
"""

import hashlib
import hmac
import secrets
from datetime import timedelta

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.email import Email
from app.core.errors import AppError
from app.core.security import hash_password
from app.db.base import utc_now
from app.models import PasswordResetToken, User
from app.models.enums import UserStatus
from app.services.auth_service import revoke_all_for_user

INVALID_CODE = ("INVALID_RESET_CODE", "The code is wrong or has expired. Request a new code.")


def _code_hash(user_id: int, code: str) -> str:
    """HMAC with the server secret, not a plain hash: there are only a million 6-digit
    codes, so a plain SHA-256 from a leaked database could be reversed in a second.
    Without JWT_SECRET it can't."""
    key = get_settings().jwt_secret.encode()
    return hmac.new(key, f"reset:{user_id}:{code}".encode(), hashlib.sha256).hexdigest()


def _active_user_by_email(db: Session, email: str) -> User | None:
    user = db.scalar(select(User).where(User.email == email))
    return user if user is not None and user.status == UserStatus.ACTIVE else None


def _expire_open_codes(db: Session, user_id: int) -> None:
    db.execute(
        update(PasswordResetToken)
        .where(PasswordResetToken.user_id == user_id, PasswordResetToken.used_at.is_(None))
        .values(used_at=utc_now())
    )


def start_reset(db: Session, email: str) -> Email | None:
    """Returns the email to send, or None if there is no such active account.
    The route sends it in the background, so both cases answer equally fast."""
    user = _active_user_by_email(db, email)
    if user is None:
        return None

    settings = get_settings()
    _expire_open_codes(db, user.id)  # only the newest code works
    code = f"{secrets.randbelow(1_000_000):06d}"
    db.add(
        PasswordResetToken(
            user_id=user.id,
            code_hash=_code_hash(user.id, code),
            expires_at=utc_now() + timedelta(minutes=settings.reset_code_minutes),
            attempts=0,
        )
    )
    db.commit()
    return Email(
        to=user.email,
        subject="Your WashMate password reset code",
        body=(
            f"Hello {user.name},\n\n"
            f"Your code is: {code}\n\n"
            f"It expires in {settings.reset_code_minutes} minutes and works once.\n"
            "If you didn't ask to reset your password, you can ignore this email.\n\n"
            "WashMate"
        ),
    )


def finish_reset(db: Session, email: str, code: str, new_password: str) -> None:
    invalid = AppError(400, *INVALID_CODE)
    user = _active_user_by_email(db, email)
    if user is None:
        raise invalid

    token = db.scalar(
        select(PasswordResetToken)
        .where(
            PasswordResetToken.user_id == user.id,
            PasswordResetToken.used_at.is_(None),
            PasswordResetToken.expires_at > utc_now(),
        )
        .order_by(PasswordResetToken.id.desc())
        .limit(1)
        .with_for_update()  # two guesses at once can't both skip the attempt count
    )
    if token is None:
        raise invalid

    if not hmac.compare_digest(token.code_hash, _code_hash(user.id, code)):  # constant-time compare
        token.attempts += 1
        if token.attempts >= get_settings().reset_code_max_attempts:
            token.used_at = utc_now()  # too many wrong tries: this code is dead
        db.commit()
        raise invalid

    user.password_hash = hash_password(new_password)
    token.used_at = utc_now()
    revoke_all_for_user(db, user.id)  # someone may know the old password: log out everywhere
    db.commit()
