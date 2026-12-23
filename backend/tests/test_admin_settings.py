"""Super Admin: platform settings (PRD 5.3, the price approval threshold)."""

from app.models import PlatformSetting
from app.models.enums import UserRole


def test_defaults_until_changed(client, admin_headers) -> None:
    r = client.get("/api/admin/settings", headers=admin_headers)
    assert r.status_code == 200
    assert r.json() == {"price_approval_threshold_pct": "20.0", "updated_at": None}


def test_change_and_read_back(client, db, admin_headers) -> None:
    r = client.put("/api/admin/settings", headers=admin_headers, json={"price_approval_threshold_pct": "12.5"})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["price_approval_threshold_pct"] == "12.5"
    assert body["updated_at"].endswith("+07:00")
    assert client.get("/api/admin/settings", headers=admin_headers).json() == body
    assert db.get(PlatformSetting, "price_approval_threshold_pct").value == "12.5"

    # whole numbers are stored without decimals; a number is accepted as well as a string
    r = client.put("/api/admin/settings", headers=admin_headers, json={"price_approval_threshold_pct": 30})
    assert r.json()["price_approval_threshold_pct"] == "30.0"
    db.rollback()  # end this session's transaction: MariaDB's repeatable read would show the old row
    assert db.get(PlatformSetting, "price_approval_threshold_pct").value == "30"


def test_rounds_to_one_decimal(client, admin_headers) -> None:
    r = client.put("/api/admin/settings", headers=admin_headers, json={"price_approval_threshold_pct": "15.25"})
    assert r.json()["price_approval_threshold_pct"] == "15.3"


def test_invalid_values(client, admin_headers) -> None:
    for bad in (-1, 100.5, "abc", None):
        r = client.put("/api/admin/settings", headers=admin_headers, json={"price_approval_threshold_pct": bad})
        assert r.status_code == 422, bad
        assert r.json()["error"]["code"] == "VALIDATION_ERROR"
    r = client.put("/api/admin/settings", headers=admin_headers, json={"price_approval_threshold_pct": 20, "other": 1})
    assert r.status_code == 422  # unknown settings are refused, not ignored
    assert client.put("/api/admin/settings", headers=admin_headers, json={}).status_code == 422


def test_bounds_are_allowed(client, admin_headers) -> None:
    for ok in (0, 100):
        r = client.put("/api/admin/settings", headers=admin_headers, json={"price_approval_threshold_pct": ok})
        assert r.status_code == 200 and r.json()["price_approval_threshold_pct"] == f"{ok}.0"


def test_only_the_super_admin(client, make_user, login) -> None:
    for role in (UserRole.CUSTOMER, UserRole.SHOP_OWNER, UserRole.SHOP_STAFF):
        headers = login(make_user(role))
        assert client.get("/api/admin/settings", headers=headers).status_code == 403
        r = client.put("/api/admin/settings", headers=headers, json={"price_approval_threshold_pct": 50})
        assert r.status_code == 403
    assert client.get("/api/admin/settings").status_code == 401
