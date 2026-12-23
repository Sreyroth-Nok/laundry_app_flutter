"""Tests for the permission dependencies in app/api/deps.py.

A small app with fake routes is used, so the checks can be tested before
the real shop and admin routes exist.
"""

import pytest
from fastapi import APIRouter, Depends, FastAPI
from fastapi.testclient import TestClient

from app.api.deps import CurrentUser, ShopCtx, ShopOwnerCtx, require_roles
from app.api.router import api_router
from app.core.errors import register_error_handlers
from app.models.enums import MemberRole, UserRole
from app.models import ShopMember

probe = APIRouter()


@probe.get("/probe/admin", dependencies=[Depends(require_roles(UserRole.SUPER_ADMIN))])
def admin_only() -> dict:
    return {"ok": True}


@probe.get("/probe/any")
def any_user(user: CurrentUser) -> dict:
    return {"id": user.id}


@probe.get("/probe/my-shop")
def my_shop(ctx: ShopCtx) -> dict:
    return {"shop_id": ctx.shop.id, "role": ctx.member_role}


@probe.put("/probe/my-shop")
def edit_my_shop(ctx: ShopOwnerCtx) -> dict:
    return {"shop_id": ctx.shop.id}


@pytest.fixture
def probe_client() -> TestClient:
    test_app = FastAPI()
    register_error_handlers(test_app)
    test_app.include_router(api_router, prefix="/api")  # real /api/auth/login
    test_app.include_router(probe)
    return TestClient(test_app)


@pytest.fixture
def probe_login(probe_client):
    def _login(user) -> dict:
        r = probe_client.post("/api/auth/login", json={"identifier": user.phone, "password": "Password123"})
        assert r.status_code == 200, r.text
        return {"Authorization": f"Bearer {r.json()['access_token']}"}

    return _login


def test_role_check(probe_client, probe_login, make_user) -> None:
    admin = probe_login(make_user(UserRole.SUPER_ADMIN))
    customer = probe_login(make_user(UserRole.CUSTOMER))

    assert probe_client.get("/probe/admin", headers=admin).status_code == 200
    denied = probe_client.get("/probe/admin", headers=customer)
    assert denied.status_code == 403
    assert denied.json()["error"]["code"] == "FORBIDDEN"
    assert probe_client.get("/probe/any", headers=customer).status_code == 200
    assert probe_client.get("/probe/any").status_code == 401


def test_shop_user_only_gets_their_own_shop(probe_client, probe_login, make_user, make_shop) -> None:
    """PRD 3.5 data isolation: the shop comes from shop_members, not from the client."""
    owner_a = make_user(UserRole.SHOP_OWNER)
    owner_b = make_user(UserRole.SHOP_OWNER)
    shop_a = make_shop(owner_a)
    shop_b = make_shop(owner_b)

    r_a = probe_client.get("/probe/my-shop", headers=probe_login(owner_a))
    r_b = probe_client.get("/probe/my-shop", headers=probe_login(owner_b))
    assert r_a.json() == {"shop_id": shop_a.id, "role": "OWNER"}
    assert r_b.json() == {"shop_id": shop_b.id, "role": "OWNER"}


def test_staff_can_use_shop_routes_but_not_owner_routes(
    probe_client, probe_login, db, make_user, make_shop
) -> None:
    """PRD test case 20 (staff cannot edit prices) relies on this check."""
    shop = make_shop()
    staff = make_user(UserRole.SHOP_STAFF)
    db.add(ShopMember(shop_id=shop.id, user_id=staff.id, member_role=MemberRole.STAFF))
    db.commit()
    headers = probe_login(staff)

    assert probe_client.get("/probe/my-shop", headers=headers).json() == {
        "shop_id": shop.id,
        "role": "STAFF",
    }
    denied = probe_client.put("/probe/my-shop", headers=headers)
    assert denied.status_code == 403


def test_customer_and_unlinked_shop_user_are_refused(probe_client, probe_login, make_user) -> None:
    customer = probe_login(make_user(UserRole.CUSTOMER))
    assert probe_client.get("/probe/my-shop", headers=customer).status_code == 403

    unlinked_staff = probe_login(make_user(UserRole.SHOP_STAFF))
    r = probe_client.get("/probe/my-shop", headers=unlinked_staff)
    assert r.status_code == 403
    assert r.json()["error"]["code"] == "NO_SHOP"
