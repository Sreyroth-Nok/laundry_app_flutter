"""Auth business logic. Routes stay thin and call these functions."""

from dataclasses import dataclass
from datetime import timedelta

from sqlalchemy import or_, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.errors import AppError
from app.core.phone import normalize_phone
from app.core.security import (
    create_access_token,
    generate_refresh_token,
    hash_password,
    hash_token,
    verify_dummy_password,
    verify_password,
)
from app.db.base import utc_now
from app.models import RefreshToken, User
from app.models.enums import UserRole, UserStatus
from app.schemas.auth import RegisterRequest


@dataclass
class TokenPair:
    access_token: str
    refresh_token: str
    expires_in: int


# ---------- Registration ----------

def create_user(
    db: Session,
    *,
    name: str,
    phone: str,
    email: str | None,
    password: str,
    role: UserRole,
) -> User:
    """Create a user, refusing a phone or email that is already used. Does not commit."""
    existing = db.scalars(
        select(User).where(or_(User.phone == phone, User.email == email) if email else User.phone == phone)
    ).all()
    for user in existing:
        if user.phone == phone:
            raise AppError(409, "PHONE_TAKEN", "This phone number is already registered.")
        if email and user.email == email:
            raise AppError(409, "EMAIL_TAKEN", "This email is already registered.")

    user = User(
        name=name,
        phone=phone,
        email=email,
        password_hash=hash_password(password),
        role=role,
        status=UserStatus.ACTIVE,
    )
    db.add(user)
    try:
        db.flush()  # sends the INSERT now, so a unique-key clash is caught here
    except IntegrityError as exc:  # two sign-ups with the same phone at the same moment
        db.rollback()
        raise AppError(409, "CONFLICT", "This phone number or email is already registered.") from exc
    return user


def register_customer(db: Session, data: RegisterRequest) -> User:
    user = create_user(
        db,
        name=data.name,
        phone=data.phone,
        email=data.email,
        password=data.password,
        role=UserRole.CUSTOMER,
    )
    db.commit()
    return user


# ---------- Login ----------

def login_key(identifier: str) -> str:
    """One key per account however it is typed, so "012 345 678" and "+85512345678"
    share the same failed-login count."""
    identifier = identifier.strip()
    if "@" in identifier:
        return identifier.lower()
    try:
        return normalize_phone(identifier)
    except ValueError:
        return identifier.lower()


def find_user_by_identifier(db: Session, identifier: str) -> User | None:
    identifier = identifier.strip()
    if "@" in identifier:
        return db.scalar(select(User).where(User.email == identifier.lower()))
    try:
        phone = normalize_phone(identifier)
    except ValueError:
        return None
    return db.scalar(select(User).where(User.phone == phone))


def authenticate(db: Session, identifier: str, password: str) -> User:
    user = find_user_by_identifier(db, identifier)
    if user is None:
        verify_dummy_password(password)  # same timing as a real check
        raise AppError(401, "INVALID_CREDENTIALS", "Phone/email or password is incorrect.")
    if not verify_password(password, user.password_hash):
        raise AppError(401, "INVALID_CREDENTIALS", "Phone/email or password is incorrect.")
    if user.status != UserStatus.ACTIVE:
        raise AppError(403, "ACCOUNT_SUSPENDED", "This account has been suspended.")
    return user


# ---------- Tokens ----------

def issue_tokens(db: Session, user: User) -> TokenPair:
    """Create a new access token and refresh token. Only the refresh token's hash is stored."""
    settings = get_settings()
    raw_refresh = generate_refresh_token()
    db.add(
        RefreshToken(
            user_id=user.id,
            token_hash=hash_token(raw_refresh),
            expires_at=utc_now() + timedelta(days=settings.refresh_token_days),
        )
    )
    db.commit()
    return TokenPair(
        access_token=create_access_token(user.id, user.role),
        refresh_token=raw_refresh,
        expires_in=settings.access_token_minutes * 60,
    )


def refresh_tokens(db: Session, raw_refresh: str) -> tuple[User, TokenPair]:
    """Rotation: the old refresh token is revoked and a new pair is issued.

    If a token that was already revoked is used again, someone may have stolen it,
    so every refresh token of that user is revoked and they must log in again.
    """
    invalid = AppError(401, "INVALID_REFRESH_TOKEN", "Session expired. Please log in again.")

    token = db.scalar(
        select(RefreshToken)
        .where(RefreshToken.token_hash == hash_token(raw_refresh))
        .with_for_update()  # two refreshes at once can't both use the same token
    )
    if token is None:
        raise invalid

    now = utc_now()
    if token.revoked_at is not None:
        revoke_all_for_user(db, token.user_id)
        db.commit()
        raise invalid
    if token.expires_at <= now:
        raise invalid

    user = db.get(User, token.user_id)
    if user is None or user.status != UserStatus.ACTIVE:
        raise AppError(403, "ACCOUNT_SUSPENDED", "This account has been suspended.")

    token.revoked_at = now
    return user, issue_tokens(db, user)  # issue_tokens commits both changes together


def revoke_refresh_token(db: Session, raw_refresh: str) -> None:
    """Logout. Succeeds silently if the token is unknown or already revoked."""
    token = db.scalar(select(RefreshToken).where(RefreshToken.token_hash == hash_token(raw_refresh)))
    if token is not None and token.revoked_at is None:
        token.revoked_at = utc_now()
        db.commit()


def revoke_all_for_user(db: Session, user_id: int) -> None:
    db.execute(
        update(RefreshToken)
        .where(RefreshToken.user_id == user_id, RefreshToken.revoked_at.is_(None))
        .values(revoked_at=utc_now())
    )
