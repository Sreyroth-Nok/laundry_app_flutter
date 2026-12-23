from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """App settings, read from environment variables or the .env file."""

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_name: str = "WashMate API"
    environment: str = "development"
    api_prefix: str = "/api"

    # Database (MySQL 8)
    db_host: str = "127.0.0.1"
    db_port: int = 3306
    db_user: str = "root"
    db_password: str = ""
    db_name: str = "washmate"

    # Comma-separated list of origins allowed to call the API (React dashboard)
    cors_origins: str = "http://localhost:5173"

    # Auth (PRD 8.2)
    jwt_secret: str = "change-me"
    jwt_algorithm: str = "HS256"
    access_token_minutes: int = 15
    refresh_token_days: int = 30
    # bcrypt cost: each +1 doubles the time. 12 ≈ 0.25 s per hash. Tests use 4 for speed.
    bcrypt_rounds: int = 12

    # Password reset (FR-05)
    reset_code_minutes: int = 15
    reset_code_max_attempts: int = 5

    # Email. console = print to the server log (development), smtp = really send, memory = tests.
    email_backend: Literal["console", "smtp", "memory"] = "console"
    email_from: str = "WashMate <no-reply@washmate.local>"
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    smtp_starttls: bool = True

    # Rate limits (PRD 8.2). Kept in memory: correct for ONE server process.
    login_failures_per_account: int = 5      # failed logins per phone/email ...
    login_failure_window_minutes: int = 15   # ... in this many minutes
    login_attempts_per_ip_per_minute: int = 30
    reset_requests_per_email: int = 3        # "forgot password" emails per address ...
    reset_request_window_minutes: int = 15   # ... in this many minutes
    reset_attempts_per_ip_per_minute: int = 20

    # Uploaded files. public/ is served at /uploads; private/ (business documents) is not.
    upload_dir: str = "uploads"

    @property
    def public_upload_dir(self) -> Path:
        return Path(self.upload_dir) / "public"

    @property
    def private_upload_dir(self) -> Path:
        return Path(self.upload_dir) / "private"

    @model_validator(mode="after")
    def _check_secret(self) -> "Settings":
        if self.environment == "production" and self.jwt_secret == "change-me":
            raise ValueError("Set JWT_SECRET in .env before running in production.")
        return self

    @property
    def server_url(self) -> str:
        """Connection URL without a database name (used to create the test database)."""
        return (
            f"mysql+pymysql://{self.db_user}:{self.db_password}"
            f"@{self.db_host}:{self.db_port}/?charset=utf8mb4"
        )

    @property
    def database_url(self) -> str:
        return self.server_url.replace("/?", f"/{self.db_name}?")

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
