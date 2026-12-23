"""Password reset with an emailed code (FR-05)."""

import re
from datetime import timedelta

from sqlalchemy import select, update

from app.core import email
from app.db.base import utc_now
from app.models import PasswordResetToken, RefreshToken

EMAIL = "dara@example.com"


def forgot(client, address=EMAIL):
    return client.post("/api/auth/password/forgot", json={"email": address})


def reset(client, code, password="BrandNew123", address=EMAIL):
    return client.post("/api/auth/password/reset", json={"email": address, "code": code, "new_password": password})


def last_code() -> str:
    return re.search(r"Your code is: (\d{6})", email.outbox[-1].body).group(1)


def can_login(client, user, password) -> bool:
    r = client.post("/api/auth/login", json={"identifier": user.phone, "password": password})
    return r.status_code == 200


def test_full_reset_flow(client, db, make_user) -> None:
    user = make_user(email=EMAIL)
    old_login = client.post("/api/auth/login", json={"identifier": EMAIL, "password": "Password123"}).json()

    r = forgot(client)
    assert r.status_code == 202
    assert len(email.outbox) == 1 and email.outbox[0].to == EMAIL

    assert reset(client, last_code()).status_code == 204
    assert can_login(client, user, "BrandNew123")
    assert not can_login(client, user, "Password123")

    # Logged out everywhere: the refresh token from before the reset is dead.
    r = client.post("/api/auth/refresh", json={"refresh_token": old_login["refresh_token"]})
    assert r.status_code == 401


def test_code_works_once(client, make_user) -> None:
    make_user(email=EMAIL)
    forgot(client)
    code = last_code()
    assert reset(client, code).status_code == 204
    again = reset(client, code, "Another123")
    assert again.status_code == 400 and again.json()["error"]["code"] == "INVALID_RESET_CODE"


def test_unknown_email_gets_the_same_answer_and_no_email(client, make_user) -> None:
    make_user(email=EMAIL)
    known, unknown = forgot(client), forgot(client, "nobody@example.com")
    assert known.status_code == unknown.status_code == 202
    assert known.json() == unknown.json()
    assert [e.to for e in email.outbox] == [EMAIL]


def test_wrong_code_and_five_strikes(client, make_user) -> None:
    user = make_user(email=EMAIL)
    forgot(client)
    right = last_code()
    wrong = "000000" if right != "000000" else "111111"

    for _ in range(5):
        assert reset(client, wrong).status_code == 400
    # After 5 wrong tries even the right code no longer works.
    assert reset(client, right).status_code == 400
    assert can_login(client, user, "Password123")


def test_expired_code(client, db, make_user) -> None:
    make_user(email=EMAIL)
    forgot(client)
    db.execute(update(PasswordResetToken).values(expires_at=utc_now() - timedelta(minutes=1)))
    db.commit()
    assert reset(client, last_code()).status_code == 400


def test_new_request_replaces_old_code(client, make_user) -> None:
    make_user(email=EMAIL)
    forgot(client)
    first = last_code()
    forgot(client)
    second = last_code()
    if first != second:  # (1 in a million they match)
        assert reset(client, first).status_code == 400
    assert reset(client, second).status_code == 204


def test_code_is_not_stored_in_plain_text(client, db, make_user) -> None:
    make_user(email=EMAIL)
    forgot(client)
    stored = db.scalar(select(PasswordResetToken.code_hash))
    assert last_code() not in stored and len(stored) == 64


def test_suspended_user_gets_no_code(client, make_user) -> None:
    from app.models.enums import UserStatus

    make_user(email=EMAIL, status=UserStatus.SUSPENDED)
    assert forgot(client).status_code == 202
    assert email.outbox == []


def test_input_validation(client) -> None:
    assert reset(client, "12345").status_code == 422  # not 6 digits
    assert reset(client, "abcdef").status_code == 422
    assert reset(client, "123456", password="short").status_code == 422
    assert forgot(client, "not-an-email").status_code == 422


def test_refresh_tokens_are_revoked(client, db, make_user) -> None:
    user = make_user(email=EMAIL)
    client.post("/api/auth/login", json={"identifier": EMAIL, "password": "Password123"})
    forgot(client)
    reset(client, last_code())
    tokens = db.scalars(select(RefreshToken).where(RefreshToken.user_id == user.id)).all()
    assert tokens and all(t.revoked_at is not None for t in tokens)
