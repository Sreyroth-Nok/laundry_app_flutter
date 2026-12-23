"""Sending email. Which way depends on EMAIL_BACKEND:

    console  print it to the server log (default; no email account needed)
    smtp     send it through SMTP_HOST (e.g. Gmail, Outlook, a provider like Brevo)
    memory   keep it in `outbox` (tests read it from there)
"""

import logging
import smtplib
from dataclasses import dataclass
from email.message import EmailMessage as _MimeMessage

from app.core.config import get_settings

logger = logging.getLogger("washmate.email")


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
    else:
        message = _MimeMessage()
        message["From"] = settings.email_from
        message["To"] = email.to
        message["Subject"] = email.subject
        message.set_content(email.body)
        try:
            with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=15) as smtp:
                if settings.smtp_starttls:
                    smtp.starttls()
                if settings.smtp_user:
                    smtp.login(settings.smtp_user, settings.smtp_password)
                smtp.send_message(message)
        except (OSError, smtplib.SMTPException):
            # Runs in the background after the response: log it, don't crash the server.
            logger.exception("Could not send email to %s", email.to)
