"""Test setup: all tests run against a separate database, washmate_test.

It is created automatically, migrated with Alembic (so migrations are tested too),
and emptied after every test.
"""

import os
import shutil
import tempfile

# Must happen before anything imports app settings or the engine.
os.environ["DB_NAME"] = "washmate_test"
TEST_UPLOAD_DIR = tempfile.mkdtemp(prefix="washmate-test-uploads-")
os.environ["UPLOAD_DIR"] = TEST_UPLOAD_DIR
os.environ["BCRYPT_ROUNDS"] = "4"  # minimum; real app uses 12
os.environ["EMAIL_BACKEND"] = "memory"  # emails go to app.core.email.outbox

from collections.abc import Callable, Iterator  # noqa: E402
from datetime import time  # noqa: E402
from decimal import Decimal  # noqa: E402
from pathlib import Path  # noqa: E402

import pytest  # noqa: E402
from alembic import command  # noqa: E402
from alembic.config import Config  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import create_engine, text  # noqa: E402
from sqlalchemy.exc import OperationalError  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

import app.models  # noqa: E402,F401
from app.core.config import get_settings  # noqa: E402
from app.core.security import hash_password  # noqa: E402
from app.db.base import Base  # noqa: E402
from app.db.session import SessionLocal, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.models import Address, Service, Shop, ShopMember, ShopOpeningHours, User  # noqa: E402
from app.models.enums import MemberRole, ShopStatus, UserRole, UserStatus  # noqa: E402

BACKEND_DIR = Path(__file__).resolve().parents[1]
TEST_PASSWORD = "Password123"


@pytest.fixture(scope="session", autouse=True)
def _test_database() -> Iterator[None]:
    settings = get_settings()
    assert settings.db_name == "washmate_test"
    server = create_engine(settings.server_url, connect_args=settings.db_connect_args)
    try:
        with server.connect() as conn:
            conn.execute(
                text(
                    "CREATE DATABASE IF NOT EXISTS `washmate_test` "
                    "CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci"
                )
            )
    except OperationalError:
        pytest.exit(f"Cannot connect to the database server at {settings.db_host}:{settings.db_port}. "
                    "Local: start MySQL in the XAMPP Control Panel.")
    finally:
        server.dispose()

    command.upgrade(Config(str(BACKEND_DIR / "alembic.ini")), "head")
    yield
    shutil.rmtree(TEST_UPLOAD_DIR, ignore_errors=True)


@pytest.fixture(autouse=True)
def _clean_tables() -> Iterator[None]:
    from app.core import email, rate_limit

    rate_limit.limiter.reset()  # every test starts with no counted attempts
    email.outbox.clear()
    yield
    with engine.begin() as conn:
        conn.execute(text("SET FOREIGN_KEY_CHECKS = 0"))
        for table in Base.metadata.sorted_tables:
            conn.execute(table.delete())
        conn.execute(text("SET FOREIGN_KEY_CHECKS = 1"))


@pytest.fixture
def client() -> TestClient:
    return TestClient(app)


@pytest.fixture
def db() -> Iterator[Session]:
    with SessionLocal() as session:
        yield session


@pytest.fixture
def make_user(db: Session) -> Callable[..., User]:
    counter = iter(range(10_000_000, 99_999_999))

    def _make(
        role: UserRole = UserRole.CUSTOMER,
        *,
        phone: str | None = None,
        email: str | None = None,
        status: UserStatus = UserStatus.ACTIVE,
        password: str = TEST_PASSWORD,
    ) -> User:
        user = User(
            name=f"Test {role.lower()}",
            phone=phone or f"+8551{next(counter)}",
            email=email,
            password_hash=hash_password(password),
            role=role,
            status=status,
        )
        db.add(user)
        db.commit()
        return user

    return _make


@pytest.fixture
def make_shop(db: Session, make_user: Callable[..., User]) -> Callable[..., Shop]:
    def _make(
        owner: User | None = None,
        *,
        status: ShopStatus = ShopStatus.APPROVED,
        name: str = "Test Laundry",
        lat: str = "11.5564",
        lng: str = "104.9282",
        radius_km: str = "5",
        avg_rating: str = "0",
    ) -> Shop:
        owner = owner or make_user(UserRole.SHOP_OWNER)
        shop = Shop(
            owner_id=owner.id,
            name=name,
            phone=owner.phone,
            address="Street 1, Phnom Penh",
            latitude=Decimal(lat),
            longitude=Decimal(lng),
            service_radius_km=Decimal(radius_km),
            avg_rating=Decimal(avg_rating),
            status=status,
        )
        db.add(shop)
        db.flush()
        db.add(ShopMember(shop_id=shop.id, user_id=owner.id, member_role=MemberRole.OWNER))
        db.commit()
        return shop

    return _make


@pytest.fixture
def add_service(db: Session) -> Callable[..., Service]:
    def _add(shop: Shop, price: str = "1.00", *, name: str | None = None, active: bool = True) -> Service:
        service = Service(
            shop_id=shop.id,
            name=name or f"Wash {price}",
            price_per_kg=Decimal(price),
            is_active=active,
        )
        db.add(service)
        db.commit()
        return service

    return _add


@pytest.fixture
def add_staff(db: Session, make_user: Callable[..., User]) -> Callable[[Shop], User]:
    def _add(shop: Shop) -> User:
        staff = make_user(UserRole.SHOP_STAFF)
        db.add(ShopMember(shop_id=shop.id, user_id=staff.id, member_role=MemberRole.STAFF))
        db.commit()
        return staff

    return _add


@pytest.fixture
def open_all_week(db: Session) -> Callable[[Shop], Shop]:
    """Open every day 07:00-19:00, so pickup slots exist whenever the tests run."""

    def _open(shop: Shop) -> Shop:
        for day in range(7):
            db.add(ShopOpeningHours(shop_id=shop.id, day_of_week=day, is_closed=False,
                                    open_time=time(7), close_time=time(19)))
        db.commit()
        return shop

    return _open


@pytest.fixture
def make_address(db: Session) -> Callable[..., Address]:
    def _make(user: User, lat: str = "11.5564", lng: str = "104.9282", *, label: str = "Home") -> Address:
        address = Address(user_id=user.id, label=label, address_detail=f"{label}, Phnom Penh",
                          latitude=Decimal(lat), longitude=Decimal(lng), is_default=False)
        db.add(address)
        db.commit()
        return address

    return _make


@pytest.fixture
def admin_headers(make_user, login) -> dict[str, str]:
    return login(make_user(UserRole.SUPER_ADMIN))


@pytest.fixture
def login(client: TestClient) -> Callable[[User], dict[str, str]]:
    """Log a user in through the API and return the Authorization header."""

    def _login(user: User, password: str = TEST_PASSWORD) -> dict[str, str]:
        response = client.post(
            "/api/auth/login", json={"identifier": user.phone, "password": password}
        )
        assert response.status_code == 200, response.text
        return {"Authorization": f"Bearer {response.json()['access_token']}"}

    return _login


@pytest.fixture
def setup(make_user, make_shop, add_service, add_staff, open_all_week, make_address, login, db):
    """For order tests: an approved shop open all week (min 3 kg, $1 delivery, $1/kg service)
    with one staff member, and a customer with a home address in range."""
    owner = make_user(UserRole.SHOP_OWNER)
    shop = open_all_week(make_shop(owner))
    shop.min_weight_kg = Decimal("3")
    shop.delivery_fee = Decimal("1.00")
    db.commit()
    service = add_service(shop, "1.00", name="Normal Washing")
    staff = add_staff(shop)
    customer = make_user()
    home = make_address(customer, "11.5600", "104.9200")
    return {
        "shop": shop,
        "service": service,
        "owner": login(owner),
        "staff": login(staff),
        "staff_user": staff,
        "customer_user": customer,
        "customer": login(customer),
        "home": home,
    }
