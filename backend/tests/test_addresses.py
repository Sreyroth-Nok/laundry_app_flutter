"""Customer addresses (FR-04)."""

from app.models.enums import UserRole

HOME = {"label": "Home", "address_detail": "St. 51, Phnom Penh", "latitude": 11.5564, "longitude": 104.9282}
WORK = {"label": "Work", "address_detail": "St. 214, Phnom Penh", "latitude": 11.56, "longitude": 104.92}


def defaults(client, headers) -> list[str]:
    return [a["label"] for a in client.get("/api/me/addresses", headers=headers).json() if a["is_default"]]


def test_first_address_is_default_and_default_can_move(client, make_user, login) -> None:
    headers = login(make_user())
    home = client.post("/api/me/addresses", headers=headers, json=HOME)
    assert home.status_code == 201 and home.json()["is_default"] is True

    client.post("/api/me/addresses", headers=headers, json=WORK)
    assert defaults(client, headers) == ["Home"]

    work_id = client.get("/api/me/addresses", headers=headers).json()[1]["id"]
    client.put(f"/api/me/addresses/{work_id}", headers=headers, json={**WORK, "is_default": True})
    assert defaults(client, headers) == ["Work"]


def test_deleting_the_default_makes_another_default(client, make_user, login) -> None:
    headers = login(make_user())
    home_id = client.post("/api/me/addresses", headers=headers, json=HOME).json()["id"]
    client.post("/api/me/addresses", headers=headers, json=WORK)

    assert client.delete(f"/api/me/addresses/{home_id}", headers=headers).status_code == 204
    assert defaults(client, headers) == ["Work"]


def test_cannot_see_or_change_another_customers_address(client, make_user, login, make_address) -> None:
    other_address = make_address(make_user())
    headers = login(make_user())
    assert client.put(f"/api/me/addresses/{other_address.id}", headers=headers, json=HOME).status_code == 404
    assert client.delete(f"/api/me/addresses/{other_address.id}", headers=headers).status_code == 404
    assert client.get("/api/me/addresses", headers=headers).json() == []


def test_only_customers_have_addresses(client, make_user, login) -> None:
    headers = login(make_user(UserRole.SHOP_OWNER))
    assert client.get("/api/me/addresses", headers=headers).status_code == 403


def test_address_limit(client, make_user, login) -> None:
    headers = login(make_user())
    for i in range(20):
        assert client.post("/api/me/addresses", headers=headers, json={**HOME, "label": f"A{i}"}).status_code == 201
    r = client.post("/api/me/addresses", headers=headers, json=HOME)
    assert r.status_code == 409 and r.json()["error"]["code"] == "TOO_MANY_ADDRESSES"
