"""What customers see (PRD 4.3, test case 5)."""

import math

from app.models.enums import ShopStatus

# Two real places in Phnom Penh, 1.67 km apart.
INDEPENDENCE_MONUMENT = ("11.5564", "104.9282")
RUSSIAN_MARKET = ("11.5446", "104.9187")
SIEM_REAP = ("13.3633", "103.8564")  # ~230 km away


def haversine_km(a: tuple[str, str], b: tuple[str, str]) -> float:
    lat1, lng1, lat2, lng2 = map(math.radians, map(float, (*a, *b)))
    h = math.sin((lat2 - lat1) / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin((lng2 - lng1) / 2) ** 2
    return 6371 * 2 * math.asin(math.sqrt(h))


def names(response) -> list[str]:
    assert response.status_code == 200, response.text
    return [s["name"] for s in response.json()["items"]]


def test_only_approved_shops_with_active_service_are_listed(client, make_shop, add_service) -> None:
    """PRD test case 5."""
    ok = make_shop(name="Visible")
    add_service(ok)
    for status in (ShopStatus.PENDING, ShopStatus.REJECTED, ShopStatus.SUSPENDED):
        add_service(make_shop(status=status, name=f"Hidden {status}"))
    make_shop(name="No services")
    add_service(make_shop(name="Only inactive"), active=False)

    assert names(client.get("/api/shops")) == ["Visible"]


def test_location_filters_by_service_radius_and_sorts_by_distance(client, make_shop, add_service) -> None:
    near = make_shop(name="Near", lat=RUSSIAN_MARKET[0], lng=RUSSIAN_MARKET[1], radius_km="5")
    small_area = make_shop(name="Small area", lat=RUSSIAN_MARKET[0], lng=RUSSIAN_MARKET[1], radius_km="1.5")
    far = make_shop(name="Far", lat=SIEM_REAP[0], lng=SIEM_REAP[1], radius_km="10")
    here = make_shop(name="Here", lat=INDEPENDENCE_MONUMENT[0], lng=INDEPENDENCE_MONUMENT[1], radius_km="1")
    for shop in (near, small_area, far, here):
        add_service(shop)

    lat, lng = INDEPENDENCE_MONUMENT
    r = client.get(f"/api/shops?lat={lat}&lng={lng}")
    assert names(r) == ["Here", "Near"]  # Small area (1.5 km) and Far don't reach the customer

    distances = {s["name"]: s["distance_km"] for s in r.json()["items"]}
    assert distances["Here"] == 0
    assert math.isclose(distances["Near"], haversine_km(INDEPENDENCE_MONUMENT, RUSSIAN_MARKET), abs_tol=0.01)

    assert len(names(client.get("/api/shops"))) == 4  # no location: no radius filter


def test_sort_by_price_and_rating_and_filters(client, make_shop, add_service) -> None:
    cheap = make_shop(name="Cheap", avg_rating="3.5")
    add_service(cheap, "0.80")
    add_service(cheap, "2.00")
    pricey = make_shop(name="Pricey", avg_rating="4.8")
    add_service(pricey, "1.50")

    assert names(client.get("/api/shops?sort=price")) == ["Cheap", "Pricey"]
    assert names(client.get("/api/shops")) == ["Pricey", "Cheap"]  # default: rating
    assert names(client.get("/api/shops?min_rating=4")) == ["Pricey"]
    assert names(client.get("/api/shops?max_price=1")) == ["Cheap"]

    cheap_row = next(s for s in client.get("/api/shops").json()["items"] if s["name"] == "Cheap")
    assert cheap_row["min_price_per_kg"] == "0.80"
    assert cheap_row["distance_km"] is None


def test_search_by_name_is_case_insensitive_and_escapes_wildcards(client, make_shop, add_service) -> None:
    add_service(make_shop(name="Sunny Laundry"))
    add_service(make_shop(name="Blue Wash"))
    assert names(client.get("/api/shops?q=sunny")) == ["Sunny Laundry"]
    assert names(client.get("/api/shops?q=%25")) == []  # a literal %, not "match everything"


def test_pagination(client, make_shop, add_service) -> None:
    for i in range(5):
        add_service(make_shop(name=f"Shop {i}"))
    page2 = client.get("/api/shops?sort=name&page=2&page_size=2").json()
    assert page2["total"] == 5
    assert [s["name"] for s in page2["items"]] == ["Shop 2", "Shop 3"]


def test_bad_location_params(client) -> None:
    assert client.get("/api/shops?lat=11.5").status_code == 422  # lat without lng
    assert client.get("/api/shops?sort=distance").status_code == 422  # needs a location
    assert client.get("/api/shops?lat=100&lng=104").status_code == 422


def test_shop_detail_shows_only_active_services(client, make_shop, add_service) -> None:
    shop = make_shop()
    add_service(shop, "1.00", name="Normal Washing")
    add_service(shop, "3.00", name="Old service", active=False)

    body = client.get(f"/api/shops/{shop.id}").json()
    assert [s["name"] for s in body["services"]] == ["Normal Washing"]
    assert "is_open_now" in body and "status" not in body and "document_url" not in body

    services = client.get(f"/api/shops/{shop.id}/services").json()
    assert [s["name"] for s in services] == ["Normal Washing"]


def test_hidden_shop_detail_is_404(client, make_shop, add_service) -> None:
    pending = make_shop(status=ShopStatus.PENDING)
    add_service(pending)
    assert client.get(f"/api/shops/{pending.id}").status_code == 404
    assert client.get(f"/api/shops/{pending.id}/services").status_code == 404
    assert client.get("/api/shops/999999").status_code == 404
