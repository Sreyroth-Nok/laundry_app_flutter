"""Plain helper functions shared by the order tests (fixtures live in conftest.py)."""

import uuid


def first_slot(client, shop_id: int) -> str:
    days = client.get(f"/api/shops/{shop_id}/pickup-slots").json()
    return next(day["slots"][0]["start"] for day in days if day["slots"])


def booking(s, client, **overrides) -> dict:
    body = {
        "service_id": s["service"].id,
        "estimated_weight": 5,
        "pickup_address_id": s["home"].id,
        "delivery_address_id": s["home"].id,
        "notes": "Separate whites",
        **overrides,
    }
    if "pickup_slot_start" not in body:
        body["pickup_slot_start"] = first_slot(client, s["shop"].id)
    return body


def book(s, client, key: str | None = None, **overrides):
    return client.post(
        "/api/orders",
        headers={**s["customer"], "Idempotency-Key": key or str(uuid.uuid4())},
        json=booking(s, client, **overrides),
    )


def set_status(client, headers, order_id, **body):
    return client.patch(f"/api/orders/{order_id}/status", headers=headers, json=body)


def complete_order(s, client, weight: float = 5) -> int:
    """Book an order and take it all the way to COMPLETED through the API. Returns its id."""
    from datetime import timedelta

    from app.core.timeutil import now_local

    staff = s["staff"]
    order_id = book(s, client).json()["id"]
    for status in ("CONFIRMED", "PICKED_UP"):
        assert set_status(client, staff, order_id, status=status).status_code == 200
    client.patch(f"/api/orders/{order_id}/weight", headers=staff, json={"actual_weight": weight})
    start = (now_local() + timedelta(hours=3)).replace(microsecond=0)
    client.patch(f"/api/orders/{order_id}/delivery-slot", headers=staff,
                 json={"start": start.isoformat(), "end": (start + timedelta(hours=2)).isoformat()})
    for status in ("READY_FOR_DELIVERY", "OUT_FOR_DELIVERY", "DELIVERED"):
        assert set_status(client, staff, order_id, status=status).status_code == 200
    payment_id = client.get(f"/api/orders/{order_id}", headers=staff).json()["payment"]["id"]
    order = client.patch(f"/api/payments/{payment_id}/status", headers=staff, json={"status": "PAID"}).json()
    assert order["status"] == "COMPLETED", order
    return order_id
