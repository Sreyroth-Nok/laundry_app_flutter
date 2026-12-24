"""Sending email. Which way depends on EMAIL_BACKEND:

    console  print it to the server log (default; no email account needed)
    smtp     send it through SMTP_HOST (e.g. Gmail, Outlook, a provider's SMTP relay)
    brevo    send it through Brevo's HTTPS API (BREVO_API_KEY). For hosts that block SMTP
             ports, such as Render's free plan: this uses port 443 like any web request.
    memory   keep it in `outbox` (tests read it from there)

Emails are sent in the background after the response, so a failure is logged and never
crashes the request or the server.
"""

import html
import json
import logging
import smtplib
import urllib.error
import urllib.request
from dataclasses import dataclass
from email.message import EmailMessage as _MimeMessage
from email.utils import parseaddr

from app.core.config import Settings, get_settings

logger = logging.getLogger("washmate.email")

BREVO_URL = "https://api.brevo.com/v3/smtp/email"
TIMEOUT_SECONDS = 15


@dataclass(frozen=True)
class Email:
    to: str
    subject: str
    body: str


outbox: list[Email] = []  # only used by the memory backend


def send_email(email: Email) -> None:
    settings = get_settings()
    if settings.email_backend == "memory":
        outbox.append(email)
    elif settings.email_backend == "console":
        # WARNING level so it shows in the default uvicorn output.
        logger.warning("EMAIL (console backend, not sent)\nTo: %s\nSubject: %s\n\n%s", email.to, email.subject, email.body)
    elif settings.email_backend == "brevo":
        _send_brevo(settings, email)
    else:
        _send_smtp(settings, email)


def _send_smtp(settings: Settings, email: Email) -> None:
    message = _MimeMessage()
    message["From"] = settings.email_from
    message["To"] = email.to
    message["Subject"] = email.subject
    message.set_content(email.body)
    try:
        with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=TIMEOUT_SECONDS) as smtp:
            if settings.smtp_starttls:
                smtp.starttls()
            if settings.smtp_user:
                smtp.login(settings.smtp_user, settings.smtp_password)
            smtp.send_message(message)
    except (OSError, smtplib.SMTPException):
        logger.exception("Could not send email to %s", email.to)


def brevo_payload(settings: Settings, email: Email) -> dict:
    """The JSON body for POST /v3/smtp/email. EMAIL_FROM "WashMate <no-reply@x.com>" becomes
    the sender; that address must be a verified sender in the Brevo account."""
    name, address = parseaddr(settings.email_from)
    sender = {"email": address, "name": name} if name else {"email": address}
    # Our emails are plain text: shown as-is (escaped, line breaks kept) in an HTML body.
    body = f'<div style="white-space: pre-wrap; font-family: sans-serif">{html.escape(email.body)}</div>'
    return {"sender": sender, "to": [{"email": email.to}], "subject": email.subject, "htmlContent": body}


def _send_brevo(settings: Settings, email: Email) -> None:
    request = urllib.request.Request(
        BREVO_URL,
        data=json.dumps(brevo_payload(settings, email)).encode(),
        headers={"api-key": settings.brevo_api_key, "Content-Type": "application/json", "Accept": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=TIMEOUT_SECONDS) as response:
            logger.info("Email to %s accepted by Brevo (HTTP %s)", email.to, response.status)
    except urllib.error.HTTPError as err:
        # Brevo answers {"code": ..., "message": ...}, e.g. an unverified sender or a wrong key.
        detail = err.read(500).decode(errors="replace")
        logger.error("Brevo refused the email to %s: HTTP %s %s", email.to, err.code, detail)
    except OSError:  # no network, DNS failure, timeout
        logger.exception("Could not reach Brevo to send email to %s", email.to)
