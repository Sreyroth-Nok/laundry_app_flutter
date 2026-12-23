"""Shop sign-up and Super Admin approval (PRD 4.2, 5.5, test cases 22-23)."""

from sqlalchemy import func, select

from app.models import Notification, Shop, ShopMember, User
from app.models.enums import ShopStatus, UserRole

SHOP_SIGNUP = {
    "owner": {"name": "Chan Sophea", "phone": "015 111 222", "email": "owner@clean.kh", "password": "Password123"},
    "shop": {
        "name": "Clean & Fresh Laundry",
        "address": "St. 271, Toul Kork, Phnom Penh",
        "latitude": 11.5655,
        "longitude": 104.8996,
    },
}


def signup(client) -> dict:
    r = client.post("/api/auth/register-shop", json=SHOP_SIGNUP)
    assert r.status_code == 201, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def visible_ids(client) -> list[int]:
    return [s["id"] for s in client.get("/api/shops").json()["items"]]


# ---------- Sign-up ----------

def test_register_shop_creates_owner_pending_shop_and_membership(client, db) -> None:
    headers = signup(client)

    me = client.get("/api/auth/me", headers=headers).json()
    assert me["role"] == "SHOP_OWNER"

    shop = client.get("/api/my-shop", headers=headers).json()
    assert shop["status"] == "PENDING"
    assert shop["phone"] == "+85515111222"  # defaults to the owner's phone
    assert shop["latitude"] == "11.5655000"

    member = db.scalar(select(ShopMember))
    assert member.member_role == "OWNER" and member.user_id == me["id"]


def test_register_shop_with_taken_phone_creates_nothing(client, db, make_user) -> None:
    make_user(phone="+85515111222")
    r = client.post("/api/auth/register-shop", json=SHOP_SIGNUP)
    assert r.status_code == 409
    assert db.scalar(select(func.count()).select_from(Shop)) == 0
    assert db.scalar(select(func.count()).select_from(User)) == 1


def test_register_shop_validates_location(client) -> None:
    bad = {**SHOP_SIGNUP, "shop": {**SHOP_SIGNUP["shop"], "latitude": 123}}
    assert client.post("/api/auth/register-shop", json=bad).status_code == 422


# ---------- Approval ----------

def test_pending_shop_is_hidden_even_with_active_service(client, admin_headers, db, add_service) -> None:
    owner_headers = signup(client)
    client.post("/api/my-shop/services", headers=owner_headers, json={"name": "Wash", "price_per_kg": 1})
    assert visible_ids(client) == []


def test_approved_shop_becomes_visible_once_it_has_a_service(client, admin_headers) -> None:
    """PRD test case 22."""
    owner_headers = signup(client)
    shop_id = client.get("/api/my-shop", headers=owner_headers).json()["id"]

    r = client.patch(f"/api/admin/shops/{shop_id}/status", headers=admin_headers, json={"action": "approve"})
    assert r.status_code == 200
    assert r.json()["status"] == "APPROVED"
    assert visible_ids(client) == []  # approved, but no active service yet

    client.post("/api/my-shop/services", headers=owner_headers, json={"name": "Wash", "price_per_kg": 1})
    assert visible_ids(client) == [shop_id]


def test_owner_is_notified_of_approval(client, admin_headers, db) -> None:
    owner_headers = signup(client)
    shop_id = client.get("/api/my-shop", headers=owner_headers).json()["id"]
    client.patch(f"/api/admin/shops/{shop_id}/status", headers=admin_headers, json={"action": "approve"})

    note = db.scalar(select(Notification))
    assert note.type == "SHOP_APPROVED" and note.shop_id == shop_id


def test_reject_needs_reason_then_owner_resubmits(client, admin_headers) -> None:
    owner_headers = signup(client)
    shop_id = client.get("/api/my-shop", headers=owner_headers).json()["id"]
    url = f"/api/admin/shops/{shop_id}/status"

    no_reason = client.patch(url, headers=admin_headers, json={"action": "reject"})
    assert no_reason.status_code == 422
    assert no_reason.json()["error"]["code"] == "REASON_REQUIRED"

    client.patch(url, headers=admin_headers, json={"action": "reject", "reason": "Photo missing"})
    shop = client.get("/api/my-shop", headers=owner_headers).json()
    assert shop["status"] == "REJECTED" and shop["status_reason"] == "Photo missing"

    shop = client.post("/api/my-shop/resubmit", headers=owner_headers).json()
    assert shop["status"] == "PENDING" and shop["status_reason"] is None

    # Resubmitting again (now PENDING) is not allowed.
    assert client.post("/api/my-shop/resubmit", headers=owner_headers).status_code == 409


def test_invalid_admin_status_changes(client, admin_headers, make_shop) -> None:
    approved = make_shop(status=ShopStatus.APPROVED)
    pending = make_shop(status=ShopStatus.PENDING)

    for shop, action in ((approved, "approve"), (pending, "suspend"), (pending, "reactivate")):
        r = client.patch(
            f"/api/admin/shops/{shop.id}/status",
            headers=admin_headers,
            json={"action": action, "reason": "x"},
        )
        assert r.status_code == 409, action
        assert r.json()["error"]["code"] == "INVALID_SHOP_STATUS_CHANGE"


def test_suspended_shop_is_hidden_and_reactivation_shows_it(client, admin_headers, make_shop, add_service) -> None:
    """PRD test case 23 (the 'orders in progress continue' part comes with orders)."""
    shop = make_shop()
    add_service(shop)
    url = f"/api/admin/shops/{shop.id}/status"
    assert visible_ids(client) == [shop.id]

    client.patch(url, headers=admin_headers, json={"action": "suspend", "reason": "Complaints"})
    assert visible_ids(client) == []
    assert client.get(f"/api/shops/{shop.id}").status_code == 404

    client.patch(url, headers=admin_headers, json={"action": "reactivate"})
    assert visible_ids(client) == [shop.id]


# ---------- Admin access ----------

def test_only_super_admin_reaches_admin_routes(client, make_user, login, make_shop) -> None:
    shop = make_shop(status=ShopStatus.PENDING)
    assert client.get("/api/admin/shops").status_code == 401
    for role in (UserRole.CUSTOMER, UserRole.SHOP_OWNER, UserRole.SHOP_STAFF):
        headers = login(make_user(role))
        assert client.get("/api/admin/shops", headers=headers).status_code == 403, role
        r = client.patch(f"/api/admin/shops/{shop.id}/status", headers=headers, json={"action": "approve"})
        assert r.status_code == 403, role


def test_admin_list_puts_pending_first_and_filters(client, admin_headers, make_shop) -> None:
    approved = make_shop(status=ShopStatus.APPROVED, name="Approved One")
    pending = make_shop(status=ShopStatus.PENDING, name="Pending One")

    items = client.get("/api/admin/shops", headers=admin_headers).json()["items"]
    assert [i["id"] for i in items] == [pending.id, approved.id]

    only_pending = client.get("/api/admin/shops?status=PENDING", headers=admin_headers).json()
    assert only_pending["total"] == 1 and only_pending["items"][0]["owner_phone"]


def test_admin_shop_detail_shows_owner(client, admin_headers, make_shop, add_service) -> None:
    shop = make_shop()
    add_service(shop)
    add_service(shop, "2.00", active=False)
    body = client.get(f"/api/admin/shops/{shop.id}", headers=admin_headers).json()
    assert body["owner"]["id"] == shop.owner_id
    assert body["active_service_count"] == 1
    assert client.get("/api/admin/shops/999999", headers=admin_headers).status_code == 404
