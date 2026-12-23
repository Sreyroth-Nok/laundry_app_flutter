"""Login and reset rate limits (PRD 8.2)."""

from app.core.config import get_settings
from app.core.rate_limit import SlidingWindowLimiter


class FakeClock:
    def __init__(self) -> None:
        self.now = 1000.0

    def __call__(self) -> float:
        return self.now


# ---------- The limiter itself ----------

def test_sliding_window() -> None:
    clock = FakeClock()
    limiter = SlidingWindowLimiter(clock)
    for _ in range(3):
        assert limiter.retry_after("k", 3, 60) is None
        limiter.add("k", 60)
    assert limiter.retry_after("k", 3, 60) == 60  # full: wait for the oldest to expire

    clock.now += 59
    assert limiter.retry_after("k", 3, 60) == 1
    clock.now += 1
    assert limiter.retry_after("k", 3, 60) is None  # the oldest attempt left the window
    assert limiter.retry_after("other", 3, 60) is None  # keys are independent


# ---------- Login ----------

def bad_login(client, identifier):
    return client.post("/api/auth/login", json={"identifier": identifier, "password": "WrongPass1"})


def test_five_failed_logins_lock_the_account_for_a_while(client, make_user) -> None:
    make_user(phone="+85512345678")
    for _ in range(5):
        assert bad_login(client, "012 345 678").status_code == 401

    # 6th try: refused before the password is even checked, even with the RIGHT password,
    # and whichever way the phone number is written.
    r = client.post("/api/auth/login", json={"identifier": "+855 12 345 678", "password": "Password123"})
    assert r.status_code == 429
    assert r.json()["error"]["code"] == "RATE_LIMITED"
    assert 0 < int(r.headers["Retry-After"]) <= 15 * 60

    other = make_user()
    ok = client.post("/api/auth/login", json={"identifier": other.phone, "password": "Password123"})
    assert ok.status_code == 200  # other accounts are not affected


def test_successful_logins_do_not_count_against_the_account(client, make_user) -> None:
    user = make_user()
    for _ in range(8):
        r = client.post("/api/auth/login", json={"identifier": user.phone, "password": "Password123"})
        assert r.status_code == 200


def test_per_ip_limit(client, make_user, monkeypatch) -> None:
    monkeypatch.setattr(get_settings(), "login_attempts_per_ip_per_minute", 3)
    users = [make_user() for _ in range(4)]
    codes = [
        client.post("/api/auth/login", json={"identifier": u.phone, "password": "Password123"}).status_code
        for u in users
    ]
    assert codes == [200, 200, 200, 429]  # 4th attempt from the same IP, even for another account


# ---------- Password reset ----------

def test_forgot_password_limited_per_email(client, make_user) -> None:
    make_user(email="dara@example.com")
    codes = [client.post("/api/auth/password/forgot", json={"email": "dara@example.com"}).status_code for _ in range(4)]
    assert codes == [202, 202, 202, 429]
    other = client.post("/api/auth/password/forgot", json={"email": "someone@example.com"})
    assert other.status_code == 202


def test_reset_attempts_limited_per_ip(client, monkeypatch) -> None:
    monkeypatch.setattr(get_settings(), "reset_attempts_per_ip_per_minute", 2)
    body = {"email": "x@example.com", "code": "123456", "new_password": "Whatever123"}
    codes = [client.post("/api/auth/password/reset", json=body).status_code for _ in range(3)]
    assert codes == [400, 400, 429]
