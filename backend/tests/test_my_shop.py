"""The shop dashboard: profile, opening hours, services, staff (PRD 3.2-3.5, 4.4)."""

from datetime import datetime, time

from sqlalchemy import select

from app.core.timeutil import CAMBODIA_TZ
from app.models import RefreshToken, ShopOpeningHours
from app.models.enums import UserRole
from app.models.shop import is_open_at

PROFILE = {
    "name": "New Name Laundry",
    "description": "Fast and clean",
    "phone": "016 333 444",
    "email": None,
    "address": "St. 63, BKK1, Phnom Penh",
    "latitude": 11.55,
    "longitude": 104.92,
    "service_radius_km": 7.5,
    "delivery_fee": 1,
    "min_weight_kg": 3,
}

WEEK = {
    "days": [
        {"day_of_week": d, "open_time": "07:00", "close_time": "19:00"} for d in range(6)
    ]
    + [{"day_of_week": 6, "is_closed": True}]
}


# ---------- Profile ----------

def test_owner_updates_profile_staff_cannot(client, make_shop, add_staff, make_user, login) -> None:
    owner = make_user(UserRole.SHOP_OWNER)
    shop = make_shop(owner)
    staff = add_staff(shop)

    r = client.put("/api/my-shop", headers=login(owner), json=PROFILE)
    assert r.status_code == 200
    body = r.json()
    assert body["name"] == "New Name Laundry"
    assert body["phone"] == "+85516333444"
    assert body["delivery_fee"] == "1.00" and body["service_radius_km"] == "7.50"

    staff_headers = login(staff)
    assert client.get("/api/my-shop", headers=staff_headers).status_code == 200
    assert client.put("/api/my-shop", headers=staff_headers, json=PROFILE).status_code == 403


def test_profile_values_are_validated(client, make_shop, make_user, login) -> None:
    owner = make_user(UserRole.SHOP_OWNER)
    make_shop(owner)
    for bad in ({"delivery_fee": -1}, {"service_radius_km": 0}, {"min_weight_kg": 99}):
        r = client.put("/api/my-shop", headers=login(owner), json={**PROFILE, **bad})
        assert r.status_code == 422, bad


# ---------- Opening hours ----------

def test_set_opening_hours_twice_updates_in_place(client, db, make_shop, make_user, login) -> None:
    owner = make_user(UserRole.SHOP_OWNER)
    shop = make_shop(owner)
    headers = login(owner)

    assert client.put("/api/my-shop/opening-hours", headers=headers, json=WEEK).status_code == 200
    changed = {"days": [*WEEK["days"][:6], {"day_of_week": 6, "open_time": "08:00", "close_time": "12:00"}]}
    body = client.put("/api/my-shop/opening-hours", headers=headers, json=changed).json()

    sunday = body["opening_hours"][6]
    assert sunday == {"day_of_week": 6, "is_closed": False, "open_time": "08:00:00", "close_time": "12:00:00"}
    rows = db.scalars(select(ShopOpeningHours).where(ShopOpeningHours.shop_id == shop.id)).all()
    assert len(rows) == 7


def test_opening_hours_validation(client, make_shop, make_user, login) -> None:
    owner = make_user(UserRole.SHOP_OWNER)
    make_shop(owner)
    headers = login(owner)
    missing_day = {"days": WEEK["days"][:6]}
    duplicate_day = {"days": [*WEEK["days"][:6], {**WEEK["days"][0]}]}
    closes_before_open = {
        "days": [*WEEK["days"][:6], {"day_of_week": 6, "open_time": "18:00", "close_time": "09:00"}]
    }
    for bad in (missing_day, duplicate_day, closes_before_open):
        assert client.put("/api/my-shop/opening-hours", headers=headers, json=bad).status_code == 422


def test_is_open_at() -> None:
    monday = [ShopOpeningHours(day_of_week=0, is_closed=False, open_time=time(7), close_time=time(19))]
    closed_monday = [ShopOpeningHours(day_of_week=0, is_closed=True)]
    mon_noon = datetime(2026, 12, 21, 12, 0, tzinfo=CAMBODIA_TZ)  # a Monday
    mon_7pm = datetime(2026, 12, 21, 19, 0, tzinfo=CAMBODIA_TZ)
    tue_noon = datetime(2026, 12, 22, 12, 0, tzinfo=CAMBODIA_TZ)

    assert is_open_at(monday, mon_noon) is True
    assert is_open_at(monday, mon_7pm) is False  # closing time itself is closed
    assert is_open_at(monday, tue_noon) is False  # no hours set for Tuesday
    assert is_open_at(closed_monday, mon_noon) is False


# ---------- Services ----------

def test_owner_manages_services(client, make_shop, make_user, login) -> None:
    owner = make_user(UserRole.SHOP_OWNER)
    make_shop(owner)
    headers = login(owner)

    created = client.post(
        "/api/my-shop/services", headers=headers, json={"name": "Washing + Ironing", "price_per_kg": 2}
    )
    assert created.status_code == 201
    service = created.json()
    assert service["price_per_kg"] == "2.00" and service["is_active"] is True

    dup = client.post("/api/my-shop/services", headers=headers, json={"name": "Washing + Ironing", "price_per_kg": 3})
    assert dup.status_code == 409

    updated = client.put(
        f"/api/my-shop/services/{service['id']}",
        headers=headers,
        json={"name": "Washing + Ironing", "price_per_kg": 2.255},
    ).json()
    assert updated["price_per_kg"] == "2.26"  # rounded half up

    off = client.patch(f"/api/my-shop/services/{service['id']}/active", headers=headers, json={"is_active": False})
    assert off.json()["is_active"] is False
    assert len(client.get("/api/my-shop/services", headers=headers).json()) == 1  # still listed for the owner


def test_price_must_be_positive(client, make_shop, make_user, login) -> None:
    owner = make_user(UserRole.SHOP_OWNER)
    make_shop(owner)
    r = client.post("/api/my-shop/services", headers=login(owner), json={"name": "Free", "price_per_kg": 0})
    assert r.status_code == 422


def test_staff_can_see_but_not_change_services(client, make_shop, add_service, add_staff, login) -> None:
    """PRD test case 20."""
    shop = make_shop()
    service = add_service(shop)
    headers = login(add_staff(shop))

    assert client.get("/api/my-shop/services", headers=headers).status_code == 200
    body = {"name": "Cheaper", "price_per_kg": 0.5}
    assert client.post("/api/my-shop/services", headers=headers, json=body).status_code == 403
    assert client.put(f"/api/my-shop/services/{service.id}", headers=headers, json=body).status_code == 403


def test_owner_cannot_touch_another_shops_service(client, make_shop, add_service, make_user, login) -> None:
    """Data isolation (PRD 3.5, test case 19 for services): looks like it doesn't exist."""
    other_service = add_service(make_shop())
    owner = make_user(UserRole.SHOP_OWNER)
    make_shop(owner)
    headers = login(owner)

    r = client.put(
        f"/api/my-shop/services/{other_service.id}", headers=headers, json={"name": "Hacked", "price_per_kg": 0.1}
    )
    assert r.status_code == 404
    r = client.patch(f"/api/my-shop/services/{other_service.id}/active", headers=headers, json={"is_active": False})
    assert r.status_code == 404


# ---------- Staff ----------

NEW_STAFF = {"name": "Vanna", "phone": "017 555 666", "password": "Staff12345"}


def test_owner_adds_staff_who_can_log_in(client, make_shop, make_user, login) -> None:
    owner = make_user(UserRole.SHOP_OWNER)
    shop = make_shop(owner)
    headers = login(owner)

    r = client.post("/api/my-shop/staff", headers=headers, json=NEW_STAFF)
    assert r.status_code == 201
    assert r.json()["phone"] == "+85517555666"
    assert [s["name"] for s in client.get("/api/my-shop/staff", headers=headers).json()] == ["Vanna"]

    staff_login = client.post("/api/auth/login", json={"identifier": "017555666", "password": "Staff12345"})
    assert staff_login.json()["user"]["role"] == "SHOP_STAFF"
    staff_headers = {"Authorization": f"Bearer {staff_login.json()['access_token']}"}
    assert client.get("/api/my-shop", headers=staff_headers).json()["id"] == shop.id


def test_removed_staff_loses_access_and_can_be_added_again(client, db, make_shop, make_user, login) -> None:
    owner = make_user(UserRole.SHOP_OWNER)
    make_shop(owner)
    headers = login(owner)
    staff_id = client.post("/api/my-shop/staff", headers=headers, json=NEW_STAFF).json()["user_id"]
    staff_login = client.post("/api/auth/login", json={"identifier": "017555666", "password": "Staff12345"}).json()
    staff_headers = {"Authorization": f"Bearer {staff_login['access_token']}"}

    assert client.delete(f"/api/my-shop/staff/{staff_id}", headers=headers).status_code == 204

    r = client.get("/api/my-shop", headers=staff_headers)
    assert r.status_code == 403 and r.json()["error"]["code"] == "NO_SHOP"
    tokens = db.scalars(select(RefreshToken).where(RefreshToken.user_id == staff_id)).all()
    assert tokens and all(t.revoked_at is not None for t in tokens)

    again = client.post("/api/my-shop/staff", headers=headers, json={**NEW_STAFF, "password": "NewPass123"})
    assert again.status_code == 201 and again.json()["user_id"] == staff_id


def test_cannot_add_existing_customer_as_staff_or_remove_owner(client, make_shop, make_user, login) -> None:
    owner = make_user(UserRole.SHOP_OWNER)
    make_shop(owner)
    customer = make_user(UserRole.CUSTOMER, phone="+85517555666")
    headers = login(owner)

    assert client.post("/api/my-shop/staff", headers=headers, json=NEW_STAFF).status_code == 409
    assert client.delete(f"/api/my-shop/staff/{owner.id}", headers=headers).status_code == 404
    assert client.delete(f"/api/my-shop/staff/{customer.id}", headers=headers).status_code == 404


def test_staff_cannot_manage_staff(client, make_shop, add_staff, login) -> None:
    headers = login(add_staff(make_shop()))
    assert client.get("/api/my-shop/staff", headers=headers).status_code == 403
    assert client.post("/api/my-shop/staff", headers=headers, json=NEW_STAFF).status_code == 403
