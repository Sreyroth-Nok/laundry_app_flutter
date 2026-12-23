"""Super Admin: users and all orders (PRD 3.4, 7.4)."""

from app.models.enums import UserRole, UserStatus
from tests.helpers import book


def users(client, headers, query=""):
    r = client.get(f"/api/admin/users{query}", headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


# ---------- Users ----------

def test_list_and_filter_users(client, admin_headers, make_user, make_shop) -> None:
    customer = make_user(UserRole.CUSTOMER, phone="+85512345678", email="dara@example.com")
    owner = make_user(UserRole.SHOP_OWNER)
    shop = make_shop(owner)

    assert users(client, admin_headers)["total"] == 3  # incl. the admin

    by_role = users(client, admin_headers, "?role=SHOP_OWNER")["items"]
    assert [(u["id"], u["shop_id"], u["shop_name"]) for u in by_role] == [(owner.id, shop.id, shop.name)]

    for q in ("012 345 678", "dara@", "Test cust"):
        found = users(client, admin_headers, f"?q={q}")["items"]
        assert [u["id"] for u in found] == [customer.id], q


def test_suspend_logs_the_user_out_everywhere(client, admin_headers, make_user) -> None:
    user = make_user()
    login = client.post("/api/auth/login", json={"identifier": user.phone, "password": "Password123"}).json()
    access = {"Authorization": f"Bearer {login['access_token']}"}

    r = client.patch(f"/api/admin/users/{user.id}/status", headers=admin_headers, json={"action": "suspend"})
    assert r.status_code == 200 and r.json()["status"] == "SUSPENDED"

    assert client.get("/api/auth/me", headers=access).status_code == 403  # current token stops working
    assert client.post("/api/auth/refresh", json={"refresh_token": login["refresh_token"]}).status_code == 401
    again = client.post("/api/auth/login", json={"identifier": user.phone, "password": "Password123"})
    assert again.status_code == 403

    r = client.patch(f"/api/admin/users/{user.id}/status", headers=admin_headers, json={"action": "reactivate"})
    assert r.json()["status"] == "ACTIVE"
    assert client.post("/api/auth/login", json={"identifier": user.phone, "password": "Password123"}).status_code == 200


def test_status_change_rules(client, admin_headers, make_user) -> None:
    other_admin = make_user(UserRole.SUPER_ADMIN)
    r = client.patch(f"/api/admin/users/{other_admin.id}/status", headers=admin_headers, json={"action": "suspend"})
    assert r.status_code == 409 and r.json()["error"]["code"] == "CANNOT_CHANGE_ADMIN"

    suspended = make_user(status=UserStatus.SUSPENDED)
    r = client.patch(f"/api/admin/users/{suspended.id}/status", headers=admin_headers, json={"action": "suspend"})
    assert r.status_code == 409 and r.json()["error"]["code"] == "ALREADY_SUSPENDED"

    active = make_user()
    r = client.patch(f"/api/admin/users/{active.id}/status", headers=admin_headers, json={"action": "reactivate"})
    assert r.status_code == 409

    assert client.patch("/api/admin/users/999999/status", headers=admin_headers, json={"action": "suspend"}).status_code == 404
    assert client.get("/api/admin/users/999999", headers=admin_headers).status_code == 404


def test_only_admin_manages_users(client, make_user, login) -> None:
    target = make_user()
    for role in (UserRole.CUSTOMER, UserRole.SHOP_OWNER, UserRole.SHOP_STAFF):
        headers = login(make_user(role))
        assert client.get("/api/admin/users", headers=headers).status_code == 403
        r = client.patch(f"/api/admin/users/{target.id}/status", headers=headers, json={"action": "suspend"})
        assert r.status_code == 403


# ---------- All orders ----------

def test_admin_sees_every_shops_orders(client, setup, admin_headers, make_user, make_shop, add_service,
                                       open_all_week, make_address, login) -> None:
    mine = book(setup, client).json()

    # A second shop with its own customer and order.
    other_shop = open_all_week(make_shop(make_user(UserRole.SHOP_OWNER), name="Other Laundry"))
    other_service = add_service(other_shop)
    other_customer = make_user()
    other_setup = {**setup, "shop": other_shop, "service": other_service,
                   "customer": login(other_customer), "home": make_address(other_customer)}
    theirs = book(other_setup, client).json()

    all_orders = client.get("/api/admin/orders", headers=admin_headers).json()
    assert {o["id"] for o in all_orders["items"]} == {mine["id"], theirs["id"]}

    by_shop = client.get(f"/api/admin/orders?shop_id={other_shop.id}", headers=admin_headers).json()
    assert [o["shop_name"] for o in by_shop["items"]] == ["Other Laundry"]

    code = mine["order_number"][-6:].lower()  # search is case-insensitive
    assert [o["id"] for o in client.get(f"/api/admin/orders?q={code}", headers=admin_headers).json()["items"]] == [mine["id"]]

    assert client.get("/api/admin/orders?status=COMPLETED", headers=admin_headers).json()["total"] == 0
    assert client.get("/api/admin/orders", headers=setup["owner"]).status_code == 403
