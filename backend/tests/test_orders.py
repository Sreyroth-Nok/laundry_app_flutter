"""Booking, idempotency, access rules and confirm/reject (PRD 4.5-4.6, test cases 6-10, 15, 19, 21)."""

import re
import uuid
from decimal import Decimal

from sqlalchemy import func, select

from app.models import Notification, Order, OrderStatusHistory
from app.models.enums import ShopStatus, UserRole
from app.services.order_workflow import FINAL_STATUSES, TRANSITIONS, can_change
from tests.helpers import book, booking, first_slot, set_status


# ---------- Quote ----------

def test_quote_shows_the_breakdown(client, setup) -> None:
    r = client.post("/api/orders/quote", json={"service_id": setup["service"].id, "estimated_weight": 2})
    assert r.status_code == 200
    assert r.json()["estimate"] == {
        "weight_kg": "2.00", "billable_weight_kg": "3.00", "price_per_kg": "1.00",
        "subtotal": "3.00", "delivery_fee": "1.00", "total": "4.00",
    }


def test_estimated_weight_rules(client, setup) -> None:
    for bad in (0.5, 51, 2.3):
        r = client.post("/api/orders/quote", json={"service_id": setup["service"].id, "estimated_weight": bad})
        assert r.status_code == 422, bad


# ---------- Create ----------

def test_book_creates_pending_order_payment_history_and_notifies_shop(client, db, setup) -> None:
    """PRD test case 6."""
    r = book(setup, client)
    assert r.status_code == 201, r.text
    order = r.json()

    assert order["status"] == "PENDING"
    assert re.fullmatch(r"WM-\d{8}-[A-Z0-9]{6}", order["order_number"])
    assert order["estimate"]["total"] == "6.00"  # 5 kg x $1 + $1
    assert order["final"] is None
    payment = {k: v for k, v in order["payment"].items() if k != "id"}
    assert payment == {"method": "COD", "status": "PENDING", "amount": "6.00", "paid_at": None}
    assert order["pickup"]["address"] == "Home, Phnom Penh"
    assert order["pickup_slot_start"].endswith("+07:00")

    history = db.scalars(select(OrderStatusHistory).where(OrderStatusHistory.order_id == order["id"])).all()
    assert [(h.from_status, h.to_status) for h in history] == [(None, "PENDING")]

    notified = set(db.scalars(select(Notification.user_id).where(Notification.type == "NEW_ORDER")))
    assert notified == {setup["shop"].owner_id, setup["staff_user"].id}


def test_same_idempotency_key_returns_the_same_order(client, db, setup) -> None:
    """PRD test case 7."""
    key = str(uuid.uuid4())
    slot = first_slot(client, setup["shop"].id)
    first = book(setup, client, key, pickup_slot_start=slot)
    again = book(setup, client, key, pickup_slot_start=slot)

    assert first.status_code == 201 and again.status_code == 200
    assert again.json()["id"] == first.json()["id"]
    assert db.scalar(select(func.count()).select_from(Order)) == 1


def test_same_key_with_a_different_order_is_refused(client, setup) -> None:
    key = str(uuid.uuid4())
    book(setup, client, key)
    r = book(setup, client, key, estimated_weight=9)
    assert r.status_code == 409 and r.json()["error"]["code"] == "IDEMPOTENCY_KEY_REUSED"


def test_idempotency_key_is_required(client, setup) -> None:
    r = client.post("/api/orders", headers=setup["customer"], json=booking(setup, client))
    assert r.status_code == 422


def test_later_price_change_does_not_change_the_order(client, db, setup) -> None:
    """PRD test case 8."""
    order_id = book(setup, client).json()["id"]
    setup["service"].price_per_kg = Decimal("9.00")
    setup["service"].name = "Renamed"
    setup["shop"].delivery_fee = Decimal("5.00")
    db.commit()

    order = client.get(f"/api/orders/{order_id}", headers=setup["customer"]).json()
    assert order["service_name"] == "Normal Washing"
    assert order["estimate"]["price_per_kg"] == "1.00"
    assert order["estimate"]["total"] == "6.00"


def test_address_outside_service_area_is_refused(client, setup, make_address) -> None:
    far = make_address(setup["customer_user"], "13.3633", "103.8564", label="Siem Reap")
    r = book(setup, client, delivery_address_id=far.id)
    assert r.status_code == 422 and r.json()["error"]["code"] == "OUTSIDE_SERVICE_AREA"


def test_invalid_slot_is_refused(client, setup) -> None:
    r = book(setup, client, pickup_slot_start="2026-01-01T09:00:00+07:00")
    assert r.status_code == 422 and r.json()["error"]["code"] == "INVALID_PICKUP_SLOT"


def test_slot_without_timezone_is_refused(client, setup) -> None:
    assert book(setup, client, pickup_slot_start="2030-01-01T09:00:00").status_code == 422


def test_cannot_book_hidden_shop_or_inactive_service(client, db, setup) -> None:
    setup["shop"].status = ShopStatus.SUSPENDED
    db.commit()
    r = book(setup, client, pickup_slot_start="2030-01-01T09:00:00+07:00")
    assert r.status_code == 409 and r.json()["error"]["code"] == "SHOP_NOT_ACCEPTING_ORDERS"

    setup["shop"].status = ShopStatus.APPROVED
    setup["service"].is_active = False
    db.commit()
    assert book(setup, client, pickup_slot_start="2030-01-01T09:00:00+07:00").status_code == 404


def test_cannot_use_another_customers_address(client, setup, make_user, make_address) -> None:
    stranger_address = make_address(make_user())
    r = book(setup, client, pickup_address_id=stranger_address.id)
    assert r.status_code == 404


def test_only_customers_can_book(client, setup) -> None:
    r = client.post(
        "/api/orders",
        headers={**setup["owner"], "Idempotency-Key": str(uuid.uuid4())},
        json=booking(setup, client),
    )
    assert r.status_code == 403


# ---------- Confirm / reject ----------

def test_staff_confirms_and_customer_is_notified(client, db, setup) -> None:
    """PRD test case 9."""
    order_id = book(setup, client).json()["id"]
    r = set_status(client, setup["staff"], order_id, status="CONFIRMED")
    assert r.status_code == 200 and r.json()["status"] == "CONFIRMED"

    customer_view = client.get(f"/api/orders/{order_id}", headers=setup["customer"]).json()
    assert customer_view["status"] == "CONFIRMED"
    note = db.scalar(select(Notification).where(Notification.user_id == setup["customer_user"].id))
    assert note.type == "ORDER_CONFIRMED" and note.order_id == order_id

    timeline = client.get(f"/api/orders/{order_id}/history", headers=setup["customer"]).json()
    assert [(h["from_status"], h["to_status"]) for h in timeline] == [(None, "PENDING"), ("PENDING", "CONFIRMED")]
    assert timeline[1]["changed_by"] == setup["staff_user"].name


def test_reject_needs_a_reason_and_cancels_payment(client, db, setup) -> None:
    """PRD test case 10."""
    order_id = book(setup, client).json()["id"]
    no_reason = set_status(client, setup["owner"], order_id, status="REJECTED")
    assert no_reason.status_code == 422 and no_reason.json()["error"]["code"] == "REASON_REQUIRED"

    r = set_status(client, setup["owner"], order_id, status="REJECTED", reason="Fully booked today")
    body = r.json()
    assert body["status"] == "REJECTED" and body["reject_reason"] == "Fully booked today"
    assert body["payment"]["status"] == "CANCELLED"


def test_status_can_only_follow_the_table(client, setup) -> None:
    """PRD test case 15."""
    order_id = book(setup, client).json()["id"]
    r = set_status(client, setup["owner"], order_id, status="DELIVERED")
    assert r.status_code == 409 and r.json()["error"]["code"] == "INVALID_TRANSITION"

    set_status(client, setup["owner"], order_id, status="CONFIRMED")
    again = set_status(client, setup["owner"], order_id, status="CONFIRMED")
    assert again.status_code == 409
    rejected_after_confirm = set_status(client, setup["owner"], order_id, status="REJECTED", reason="x")
    assert rejected_after_confirm.status_code == 409


def test_workflow_table_rules() -> None:
    for (frm, _to) in TRANSITIONS:
        assert frm not in FINAL_STATUSES, "final statuses must have no way out"
    assert can_change("PENDING", "CONFIRMED", "shop")
    assert not can_change("PENDING", "CONFIRMED", "customer")
    assert not can_change("PENDING", "DELIVERED", "shop")
    assert not can_change("PICKED_UP", "PROCESSING", "shop")  # only the system, after weighing
    assert not can_change("DELIVERED", "COMPLETED", "shop")  # only the system, when paid


# ---------- Who can see what ----------

def test_other_shop_cannot_see_or_change_the_order(client, setup, make_user, make_shop, login) -> None:
    """PRD test case 19."""
    order_id = book(setup, client).json()["id"]
    other_owner = make_user(UserRole.SHOP_OWNER)
    make_shop(other_owner)
    headers = login(other_owner)

    assert client.get(f"/api/orders/{order_id}", headers=headers).status_code == 404
    assert set_status(client, headers, order_id, status="CONFIRMED").status_code == 404
    assert client.get("/api/my-shop/orders", headers=headers).json()["total"] == 0


def test_other_customer_cannot_see_the_order(client, setup, make_user, login) -> None:
    """PRD test case 21."""
    order_id = book(setup, client).json()["id"]
    stranger = login(make_user())
    assert client.get(f"/api/orders/{order_id}", headers=stranger).status_code == 404
    assert client.get(f"/api/orders/{order_id}/history", headers=stranger).status_code == 404
    assert client.get("/api/orders", headers=stranger).json()["total"] == 0


def test_customer_cannot_confirm_own_order(client, setup) -> None:
    order_id = book(setup, client).json()["id"]
    assert set_status(client, setup["customer"], order_id, status="CONFIRMED").status_code == 403


def test_super_admin_can_read_any_order(client, setup, admin_headers) -> None:
    order_id = book(setup, client).json()["id"]
    assert client.get(f"/api/orders/{order_id}", headers=admin_headers).status_code == 200


def test_order_lists_and_filters(client, setup) -> None:
    first = book(setup, client).json()["id"]
    second = book(setup, client).json()["id"]
    set_status(client, setup["owner"], first, status="CONFIRMED")

    mine = client.get("/api/orders", headers=setup["customer"]).json()
    assert [o["id"] for o in mine["items"]] == [second, first]  # newest first

    pending = client.get("/api/my-shop/orders?status=PENDING", headers=setup["staff"]).json()
    assert [o["id"] for o in pending["items"]] == [second]
    assert pending["items"][0]["customer_name"]

    today = client.get("/api/my-shop/orders?from=2000-01-01&to=2000-01-02", headers=setup["staff"]).json()
    assert today["total"] == 0
