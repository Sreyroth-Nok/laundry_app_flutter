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
