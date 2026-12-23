from datetime import timedelta

from fastapi.testclient import TestClient
from sqlalchemy import select

from app.core.security import create_access_token
from app.models import RefreshToken, User
from app.models.enums import UserRole, UserStatus

NEW_USER = {
    "name": "Sok Dara",
    "phone": "012 345 678",
    "email": "Dara@Example.com",
    "password": "Password123",
}


def register(client: TestClient, **overrides) -> dict:
    response = client.post("/api/auth/register", json={**NEW_USER, **overrides})
    assert response.status_code == 201, response.text
    return response.json()


# ---------- Register ----------

def test_register_creates_customer_and_returns_tokens(client, db) -> None:
    body = register(client)

    assert body["user"]["role"] == "CUSTOMER"
    assert body["user"]["phone"] == "+85512345678"  # normalized
    assert body["user"]["email"] == "dara@example.com"  # lower-cased
    assert "password_hash" not in body["user"]
    assert body["access_token"] and body["refresh_token"]

    user = db.scalar(select(User).where(User.phone == "+85512345678"))
    assert user.password_hash != NEW_USER["password"]  # stored hashed
    assert user.password_hash.startswith("$2b$")  # bcrypt


def test_register_same_phone_in_other_format_is_refused(client) -> None:
    register(client)
    response = client.post(
        "/api/auth/register", json={**NEW_USER, "phone": "+855 12 345 678", "email": None}
    )
    assert response.status_code == 409
    assert response.json() == {
        "error": {"code": "PHONE_TAKEN", "message": "This phone number is already registered."}
    }


def test_register_same_email_is_refused(client) -> None:
    register(client)
    response = client.post(
        "/api/auth/register", json={**NEW_USER, "phone": "098765432", "email": "dara@example.com"}
    )
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "EMAIL_TAKEN"


def test_register_without_email_is_allowed_twice(client) -> None:
    register(client, email=None)
    register(client, email=None, phone="098765432")


def test_register_validation_errors(client) -> None:
    for bad in ({"password": "short"}, {"phone": "abc"}, {"email": "not-an-email"}, {"name": " "}):
        response = client.post("/api/auth/register", json={**NEW_USER, **bad})
        assert response.status_code == 422, bad
        assert response.json()["error"]["code"] == "VALIDATION_ERROR"


# ---------- Login ----------

def test_login_with_phone_in_any_format_and_with_email(client) -> None:
    register(client)
    for identifier in ("012345678", "+85512345678", "DARA@example.com"):
        response = client.post(
            "/api/auth/login", json={"identifier": identifier, "password": "Password123"}
        )
        assert response.status_code == 200, identifier


def test_login_wrong_password_and_unknown_user_give_same_error(client) -> None:
    register(client)
    wrong_password = client.post(
        "/api/auth/login", json={"identifier": "012345678", "password": "Wrong1234"}
    )
    unknown_user = client.post(
        "/api/auth/login", json={"identifier": "099999999", "password": "Password123"}
    )
    assert wrong_password.status_code == unknown_user.status_code == 401
    assert wrong_password.json() == unknown_user.json()


def test_suspended_user_cannot_log_in(client, make_user) -> None:
    """PRD test case 4."""
    user = make_user(status=UserStatus.SUSPENDED)
    response = client.post(
        "/api/auth/login", json={"identifier": user.phone, "password": "Password123"}
    )
    assert response.status_code == 403
    assert response.json()["error"]["code"] == "ACCOUNT_SUSPENDED"


# ---------- Access token / me ----------

def test_me_returns_current_user(client) -> None:
    body = register(client)
    response = client.get(
        "/api/auth/me", headers={"Authorization": f"Bearer {body['access_token']}"}
    )
    assert response.status_code == 200
    assert response.json()["phone"] == "+85512345678"


def test_me_without_or_with_bad_token(client, make_user) -> None:
    assert client.get("/api/auth/me").json()["error"]["code"] == "NOT_AUTHENTICATED"

    bad = client.get("/api/auth/me", headers={"Authorization": "Bearer not-a-jwt"})
    assert bad.status_code == 401
    assert bad.json()["error"]["code"] == "INVALID_TOKEN"

    user = make_user()
    expired = create_access_token(user.id, user.role, expires_in=timedelta(seconds=-1))
    response = client.get("/api/auth/me", headers={"Authorization": f"Bearer {expired}"})
    assert response.status_code == 401
    assert response.json()["error"]["code"] == "TOKEN_EXPIRED"


def test_token_signed_with_other_secret_is_rejected(client, make_user) -> None:
    import jwt

    user = make_user()
    forged = jwt.encode(
        {"sub": str(user.id), "role": "SUPER_ADMIN", "type": "access", "exp": 9999999999},
        "attacker-secret",
        algorithm="HS256",
    )
    response = client.get("/api/auth/me", headers={"Authorization": f"Bearer {forged}"})
    assert response.status_code == 401


def test_suspension_takes_effect_on_existing_access_token(client, db, make_user, login) -> None:
    user = make_user()
    headers = login(user)
    user.status = UserStatus.SUSPENDED
    db.commit()

    response = client.get("/api/auth/me", headers=headers)
    assert response.status_code == 403


# ---------- Refresh / logout ----------

def test_refresh_rotates_tokens(client) -> None:
    first = register(client)
    response = client.post("/api/auth/refresh", json={"refresh_token": first["refresh_token"]})
    assert response.status_code == 200
    second = response.json()
    assert second["refresh_token"] != first["refresh_token"]

    # The new access token works.
    me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {second['access_token']}"})
    assert me.status_code == 200


def test_reusing_old_refresh_token_logs_out_everywhere(client, db) -> None:
    first = register(client)
    second = client.post("/api/auth/refresh", json={"refresh_token": first["refresh_token"]}).json()

    # Someone replays the old (already used) token: refused ...
    replay = client.post("/api/auth/refresh", json={"refresh_token": first["refresh_token"]})
    assert replay.status_code == 401
    # ... and as a precaution the newest token is revoked too.
    again = client.post("/api/auth/refresh", json={"refresh_token": second["refresh_token"]})
    assert again.status_code == 401

    tokens = db.scalars(select(RefreshToken)).all()
    assert all(t.revoked_at is not None for t in tokens)


def test_logout_then_old_refresh_token_is_refused(client) -> None:
    """PRD test case 26."""
    body = register(client)
    assert client.post("/api/auth/logout", json={"refresh_token": body["refresh_token"]}).status_code == 204
    response = client.post("/api/auth/refresh", json={"refresh_token": body["refresh_token"]})
    assert response.status_code == 401
    assert response.json()["error"]["code"] == "INVALID_REFRESH_TOKEN"


def test_logout_twice_is_harmless(client) -> None:
    body = register(client)
    for _ in range(2):
        assert client.post("/api/auth/logout", json={"refresh_token": body["refresh_token"]}).status_code == 204


def test_refresh_token_is_stored_hashed(client, db) -> None:
    body = register(client)
    stored = db.scalars(select(RefreshToken.token_hash)).all()
    assert body["refresh_token"] not in stored
    assert len(stored) == 1 and len(stored[0]) == 64  # sha256 hex
