"""Email backends: Brevo's HTTPS API (for hosts that block SMTP, e.g. Render's free plan).
No real request is made: urlopen is replaced by a fake that records the request."""

import io
import json
import logging
import urllib.error

import pytest
from pydantic import ValidationError

from app.core import email as email_module
from app.core.config import Settings
from app.core.email import Email, send_email

BREVO = {"email_backend": "brevo", "brevo_api_key": "xkeysib-test", "email_from": "WashMate <no-reply@washmate.test>"}
MESSAGE = Email(to="dara@example.com", subject="Your WashMate code", body="Your code is: 123456\n<b>not bold</b>")


class FakeResponse:
    status = 201

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False


@pytest.fixture
def brevo(monkeypatch):
    """Switch the email module to the Brevo backend and record what would be sent."""
    sent: list = []
    monkeypatch.setattr(email_module, "get_settings", lambda: Settings(**BREVO))

    def fake_urlopen(request, timeout):
        sent.append((request, timeout))
        return FakeResponse()

    monkeypatch.setattr(email_module.urllib.request, "urlopen", fake_urlopen)
    return sent


def test_brevo_request(brevo) -> None:
    send_email(MESSAGE)

    (request, timeout), = brevo
    assert request.full_url == "https://api.brevo.com/v3/smtp/email" and request.get_method() == "POST"
    assert request.get_header("Api-key") == "xkeysib-test"  # urllib capitalises header names
    assert request.get_header("Content-type") == "application/json"
    assert timeout == 15
    body = json.loads(request.data)
    assert body["sender"] == {"email": "no-reply@washmate.test", "name": "WashMate"}
    assert body["to"] == [{"email": "dara@example.com"}]
    assert body["subject"] == "Your WashMate code"
    assert "Your code is: 123456" in body["htmlContent"]
    assert "&lt;b&gt;not bold&lt;/b&gt;" in body["htmlContent"]  # text is escaped, never run as HTML
    assert "pre-wrap" in body["htmlContent"]  # line breaks kept


def test_sender_without_a_name(monkeypatch) -> None:
    settings = Settings(**{**BREVO, "email_from": "no-reply@washmate.test"})
    assert email_module.brevo_payload(settings, MESSAGE)["sender"] == {"email": "no-reply@washmate.test"}


def test_refused_email_is_logged_not_raised(brevo, monkeypatch, caplog) -> None:
    def refuse(request, timeout):
        body = io.BytesIO(b'{"code":"unauthorized","message":"Key not found"}')
        raise urllib.error.HTTPError(request.full_url, 401, "Unauthorized", None, body)

    monkeypatch.setattr(email_module.urllib.request, "urlopen", refuse)
    with caplog.at_level(logging.ERROR, logger="washmate.email"):
        send_email(MESSAGE)  # must not raise: it runs after the response was sent
    assert "Brevo refused the email to dara@example.com: HTTP 401" in caplog.text
    assert "Key not found" in caplog.text


def test_network_failure_is_logged_not_raised(brevo, monkeypatch, caplog) -> None:
    def offline(request, timeout):
        raise urllib.error.URLError("Name or service not known")

    monkeypatch.setattr(email_module.urllib.request, "urlopen", offline)
    with caplog.at_level(logging.ERROR, logger="washmate.email"):
        send_email(MESSAGE)
    assert "Could not reach Brevo" in caplog.text


def test_brevo_needs_an_api_key() -> None:
    with pytest.raises(ValidationError, match="BREVO_API_KEY"):
        Settings(email_backend="brevo", brevo_api_key="")


def test_forgot_password_sends_through_brevo(client, make_user, brevo) -> None:
    """The real flow: the reset code goes out through the Brevo API."""
    make_user(email="dara@example.com")
    r = client.post("/api/auth/password/forgot", json={"email": "dara@example.com"})
    assert r.status_code == 202

    (request, _), = brevo
    body = json.loads(request.data)
    assert body["to"] == [{"email": "dara@example.com"}]
    assert "Your code is:" in body["htmlContent"]
