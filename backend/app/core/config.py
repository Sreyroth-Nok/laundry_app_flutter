from functools import lru_cache
from typing import Literal

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy.engine import URL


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
    db_password: str = Field("", repr=False)  # repr=False: never printed in errors or logs
    db_name: str = "washmate"
    # Encrypted connection, required by hosted databases such as TiDB Cloud.
    # The server's certificate and host name are checked against DB_SSL_CA, or, when that
    # is empty, against the common trusted certificates (certifi).
    db_ssl: bool = False
    db_ssl_ca: str = ""

    # Comma-separated list of origins allowed to call the API (React dashboard)
    cors_origins: str = "http://localhost:5173"

    # Auth (PRD 8.2)
    jwt_secret: str = Field("change-me", repr=False)
    jwt_algorithm: str = "HS256"
    access_token_minutes: int = 15
    refresh_token_days: int = 30
    # bcrypt cost: each +1 doubles the time. 12 ≈ 0.25 s per hash. Tests use 4 for speed.
    bcrypt_rounds: int = 12

    # Password reset (FR-05)
    reset_code_minutes: int = 15
    reset_code_max_attempts: int = 5

    # Email. console = print to the server log (development), smtp / brevo = really send,
    # memory = tests. Use brevo (HTTPS API) where SMTP ports are blocked, e.g. Render's free plan.
    email_backend: Literal["console", "smtp", "brevo", "memory"] = "console"
    email_from: str = "WashMate <no-reply@washmate.local>"
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = Field("", repr=False)
    smtp_starttls: bool = True
    brevo_api_key: str = Field("", repr=False)

    # Rate limits (PRD 8.2). Kept in memory: correct for ONE server process.
    login_failures_per_account: int = 5      # failed logins per phone/email ...
    login_failure_window_minutes: int = 15   # ... in this many minutes
    login_attempts_per_ip_per_minute: int = 30
    reset_requests_per_email: int = 3        # "forgot password" emails per address ...
    reset_request_window_minutes: int = 15   # ... in this many minutes
    reset_attempts_per_ip_per_minute: int = 20

    # Uploads are stored in the database (stored_files). This folder is only read by
    # scripts/import_uploads.py, to bring in files saved on disk by older versions.
    upload_dir: str = "uploads"

    @model_validator(mode="after")
    def _check_required(self) -> "Settings":
        if self.environment == "production" and self.jwt_secret == "change-me":
            raise ValueError("Set JWT_SECRET in .env before running in production.")
        if self.email_backend == "brevo" and not self.brevo_api_key:
            raise ValueError("EMAIL_BACKEND=brevo needs BREVO_API_KEY (Brevo → SMTP & API → API keys).")
        return self

    @property
    def db_connect_args(self) -> dict:
        """Extra PyMySQL arguments: used by the app, Alembic and the tests alike."""
        if not self.db_ssl:
            return {}
        import certifi

        return {"ssl_ca": self.db_ssl_ca or certifi.where(), "ssl_verify_cert": True, "ssl_verify_identity": True}

    @property
    def server_url(self) -> str:
        """Connection URL without a database name (used to create the test database)."""
        return self._url(None)

    @property
    def database_url(self) -> str:
        return self._url(self.db_name)

    def _url(self, database: str | None) -> str:
        # URL.create escapes the user and password, so characters like @ / : # in a
        # hosted database's generated password can't break the URL.
        return URL.create(
            "mysql+pymysql",
            username=self.db_user,
            password=self.db_password or None,
            host=self.db_host,
            port=self.db_port,
            database=database,
            query={"charset": "utf8mb4"},
        ).render_as_string(hide_password=False)

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
