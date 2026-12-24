from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from fastapi.testclient import TestClient
from sqlalchemy import inspect

from app.db.base import Base
from app.db.session import engine

EXPECTED_TABLES = {
    "users",
    "refresh_tokens",
    "password_reset_tokens",
    "shops",
    "shop_members",
    "shop_opening_hours",
    "addresses",
    "services",
    "orders",
    "order_status_history",
    "payments",
    "reviews",
    "notifications",
    "platform_settings",
    "stored_files",
}


def test_models_define_all_prd_tables() -> None:
    assert set(Base.metadata.tables) == EXPECTED_TABLES


def test_migrations_create_all_tables() -> None:
    assert EXPECTED_TABLES <= set(inspect(engine).get_table_names())


def test_migrations_match_models() -> None:
    """Fails if a model was changed without a new migration: run alembic revision --autogenerate."""
    with engine.connect() as conn:
        diff = compare_metadata(MigrationContext.configure(conn), Base.metadata)
    assert diff == []


def test_health_db_endpoint(client: TestClient) -> None:
    response = client.get("/api/health/db")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"


def test_tls_settings_for_hosted_databases(tmp_path) -> None:
    """DB_SSL: the connection is encrypted and the server's certificate AND host name are checked."""
    import certifi

    from app.core.config import Settings

    assert Settings(db_ssl=False).db_connect_args == {}
    args = Settings(db_ssl=True).db_connect_args
    assert args == {"ssl_ca": certifi.where(), "ssl_verify_cert": True, "ssl_verify_identity": True}
    own_ca = str(tmp_path / "ca.pem")
    assert Settings(db_ssl=True, db_ssl_ca=own_ca).db_connect_args["ssl_ca"] == own_ca


def test_database_url_escapes_odd_passwords() -> None:
    """Hosted databases generate passwords; characters like @ / : # % must not break the URL."""
    from sqlalchemy.engine import make_url

    from app.core.config import Settings

    settings = Settings(db_user="4Xq.root", db_password="p@ss/w:rd#%x", db_host="db.example.com", db_port=4000, db_name="washmate")
    url = make_url(settings.database_url)
    assert (url.username, url.password, url.host, url.port, url.database) == ("4Xq.root", "p@ss/w:rd#%x", "db.example.com", 4000, "washmate")
    assert url.query["charset"] == "utf8mb4"
    assert make_url(settings.server_url).database is None
    # root with no password (XAMPP's default): no ":" or empty password in the URL, as before.
    # Values are given explicitly: DB_* environment variables (e.g. while testing against TiDB)
    # would otherwise replace the defaults.
    local = Settings(db_user="root", db_password="", db_host="127.0.0.1", db_port=3306)
    assert local.database_url.startswith("mysql+pymysql://root@127.0.0.1:3306/")


def test_secrets_never_appear_in_printed_settings() -> None:
    """A failing test or a log line may print the settings: secrets must not show up there."""
    from app.core.config import Settings

    settings = Settings(db_password="db-secret-1", jwt_secret="jwt-secret-2", smtp_password="smtp-secret-3",
                        brevo_api_key="brevo-secret-4")
    printed = repr(settings) + str(settings)
    for secret in ("db-secret-1", "jwt-secret-2", "smtp-secret-3", "brevo-secret-4"):
        assert secret not in printed
    assert settings.db_password == "db-secret-1"  # still usable by the app
