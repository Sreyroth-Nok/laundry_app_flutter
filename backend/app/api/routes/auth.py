from fastapi import APIRouter, BackgroundTasks, Request, status

from app.api.deps import CurrentUser, DbSession
from app.core import rate_limit
from app.core.config import get_settings
from app.core.email import send_email
from app.core.errors import AppError
from app.models import User
from app.schemas.auth import (
    ForgotPasswordRequest,
    LoginRequest,
    MessageOut,
    RefreshRequest,
    RegisterRequest,
    ResetPasswordRequest,
    TokenResponse,
    UserOut,
)
from app.schemas.shop import ShopRegisterRequest
from app.services import auth_service, password_service, shop_service
from app.services.auth_service import TokenPair

router = APIRouter(prefix="/auth", tags=["auth"])


def _token_response(user: User, pair: TokenPair) -> TokenResponse:
    return TokenResponse(
        access_token=pair.access_token,
        refresh_token=pair.refresh_token,
        expires_in=pair.expires_in,
        user=UserOut.model_validate(user),
    )


@router.post("/register", status_code=status.HTTP_201_CREATED, response_model=TokenResponse)
def register(data: RegisterRequest, db: DbSession) -> TokenResponse:
    """Create a customer account and log them in straight away."""
    user = auth_service.register_customer(db, data)
    return _token_response(user, auth_service.issue_tokens(db, user))


@router.post("/register-shop", status_code=status.HTTP_201_CREATED, response_model=TokenResponse)
def register_shop(data: ShopRegisterRequest, db: DbSession) -> TokenResponse:
    """FR-07: shop owner sign-up from the web dashboard. The shop starts as PENDING;
    the owner can log in, set up services and hours, and wait for approval."""
    owner, _shop = shop_service.register_shop(db, data)
    return _token_response(owner, auth_service.issue_tokens(db, owner))


def _client_ip(request: Request) -> str:
    # Behind a reverse proxy (nginx) this is the proxy's address: configure uvicorn's
    # --proxy-headers / --forwarded-allow-ips then, so the real client IP is used.
    return request.client.host if request.client else "unknown"


@router.post("/login", response_model=TokenResponse)
def login(data: LoginRequest, request: Request, db: DbSession) -> TokenResponse:
    """Log in with phone number or email.

    Limits (PRD 8.2): every attempt counts against the IP (30/min);
    only FAILED attempts count against the account (5 per 15 min), so a real user
    who logs in normally is never blocked, but guessing a password is."""
    s = get_settings()
    rate_limit.hit(f"login-ip:{_client_ip(request)}", s.login_attempts_per_ip_per_minute, 60)

    account_key = f"login-fail:{auth_service.login_key(data.identifier)}"
    window = s.login_failure_window_minutes * 60
    rate_limit.ensure_allowed(account_key, s.login_failures_per_account, window)
    try:
        user = auth_service.authenticate(db, data.identifier, data.password)
    except AppError as exc:
        if exc.code == "INVALID_CREDENTIALS":
            rate_limit.limiter.add(account_key, window)
        raise
    return _token_response(user, auth_service.issue_tokens(db, user))


@router.post("/refresh", response_model=TokenResponse)
def refresh(data: RefreshRequest, db: DbSession) -> TokenResponse:
    """Swap a refresh token for a new access token and a new refresh token."""
    user, pair = auth_service.refresh_tokens(db, data.refresh_token)
    return _token_response(user, pair)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(data: RefreshRequest, db: DbSession) -> None:
    """Revoke the refresh token. The app should also delete both tokens it stored."""
    auth_service.revoke_refresh_token(db, data.refresh_token)


@router.get("/me", response_model=UserOut)
def me(user: CurrentUser) -> User:
    return user


# ---------- Password reset (FR-05) ----------

@router.post("/password/forgot", status_code=status.HTTP_202_ACCEPTED, response_model=MessageOut)
def forgot_password(
    data: ForgotPasswordRequest, request: Request, background: BackgroundTasks, db: DbSession
) -> MessageOut:
    """Always the same answer, so it can't be used to find out which emails have accounts.
    The email is sent after the response (in the background), so the time taken is the same too."""
    s = get_settings()
    rate_limit.hit(f"reset-ip:{_client_ip(request)}", s.reset_attempts_per_ip_per_minute, 60)
    rate_limit.hit(f"reset-email:{data.email}", s.reset_requests_per_email, s.reset_request_window_minutes * 60)

    email = password_service.start_reset(db, data.email)
    if email is not None:
        background.add_task(send_email, email)
    return MessageOut(message="If an account uses this email, we have sent it a 6-digit code.")


@router.post("/password/reset", status_code=status.HTTP_204_NO_CONTENT)
def reset_password(data: ResetPasswordRequest, request: Request, db: DbSession) -> None:
    """Set a new password with the emailed code. Logs the account out on every device."""
    s = get_settings()
    rate_limit.hit(f"reset-ip:{_client_ip(request)}", s.reset_attempts_per_ip_per_minute, 60)
    password_service.finish_reset(db, data.email, data.code, data.new_password)
