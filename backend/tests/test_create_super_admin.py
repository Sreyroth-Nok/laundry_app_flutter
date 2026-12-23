import pytest

from app.core.errors import AppError
from app.models.enums import UserRole
from scripts.create_super_admin import create_super_admin


def test_creates_super_admin_who_can_log_in(client, db) -> None:
    user = create_super_admin(
        db, name="Admin", phone="011 222 333", email="Admin@WashMate.local", password="AdminPass1"
    )
    assert user.role == UserRole.SUPER_ADMIN
    assert user.phone == "+85511222333"

    response = client.post(
        "/api/auth/login", json={"identifier": "admin@washmate.local", "password": "AdminPass1"}
    )
    assert response.status_code == 200
    assert response.json()["user"]["role"] == "SUPER_ADMIN"


def test_refuses_duplicate_phone_and_short_password(db, make_user) -> None:
    make_user(phone="+85511222333")
    with pytest.raises(AppError):
        create_super_admin(db, name="Admin", phone="011222333", email=None, password="AdminPass1")
    with pytest.raises(AppError):
        create_super_admin(db, name="Admin", phone="099888777", email=None, password="short")
