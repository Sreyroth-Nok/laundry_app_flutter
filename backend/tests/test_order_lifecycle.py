"""After booking: cancel, weigh, approve price, deliver, pay (PRD 5.3-5.4, 6, test cases 11-18, 23).

The `setup` shop charges $1.00/kg with a 3 kg minimum and a $1.00 delivery fee.
A 5 kg booking is estimated at $6.00, so the price-approval limit (+20%) is $7.20.
"""

from datetime import timedelta

import pytest
from sqlalchemy import select

from app.core.timeutil import now_local
from app.models import Notification, PlatformSetting
from app.models.enums import ShopStatus, UserRole
from tests.helpers import book, set_status


def get(client, s, order_id):
    return client.get(f"/api/orders/{order_id}", headers=s["customer"]).json()


def weigh(client, headers, order_id, kg):
    return client.patch(f"/api/orders/{order_id}/weight", headers=headers, json={"actual_weight": kg})


def delivery_slot(client, headers, order_id, hours_from_now=3):
    start = (now_local() + timedelta(hours=hours_from_now)).replace(microsecond=0)
    return client.patch(
        f"/api/orders/{order_id}/delivery-slot",
        headers=headers,
        json={"start": start.isoformat(), "end": (start + timedelta(hours=2)).isoformat()},
    )


def pay(client, headers, order):
    return client.patch(f"/api/payments/{order['payment']['id']}/status", headers=headers, json={"status": "PAID"})


@pytest.fixture
def picked_up(client, setup):
    """A booked (5 kg, $6.00), confirmed and picked-up order. Returns its id."""
    order_id = book(setup, client).json()["id"]
    set_status(client, setup["staff"], order_id, status="CONFIRMED")
    assert set_status(client, setup["staff"], order_id, status="PICKED_UP").status_code == 200
    return order_id


# ---------- The happy path ----------

def test_full_lifecycle_to_completed(client, db, setup, picked_up) -> None:
    """PRD test cases 11 and 18, and the timeline."""
    staff, order_id = setup["staff"], picked_up

    # 6 kg -> $7.00, which is +16.7%: within 20%, so washing starts automatically.
    r = weigh(client, staff, order_id, 6)
    assert r.status_code == 200, r.text
    order = r.json()
    assert order["status"] == "PROCESSING"
    assert order["final"]["total"] == "7.00" and order["price_difference"] == "1.00"
    assert order["payment"]["amount"] == "7.00"

    assert delivery_slot(client, staff, order_id).status_code == 200
    for status in ("READY_FOR_DELIVERY", "OUT_FOR_DELIVERY", "DELIVERED"):
        r = set_status(client, staff, order_id, status=status)
        assert r.status_code == 200, (status, r.text)
    assert r.json()["status"] == "DELIVERED"  # not paid yet

    r = pay(client, staff, r.json())
    assert r.status_code == 200
    order = r.json()
    assert order["status"] == "COMPLETED"
    assert order["payment"]["status"] == "PAID" and order["payment"]["paid_at"]

    timeline = client.get(f"/api/orders/{order_id}/history", headers=setup["customer"]).json()
    assert [h["to_status"] for h in timeline] == [
        "PENDING", "CONFIRMED", "PICKED_UP", "PROCESSING",
        "READY_FOR_DELIVERY", "OUT_FOR_DELIVERY", "DELIVERED", "COMPLETED",
    ]
    assert timeline[3]["changed_by"] is None  # set by the system after weighing
    assert "Weighed 6.0 kg" in timeline[3]["note"]

    types = list(db.scalars(
        select(Notification.type).where(Notification.user_id == setup["customer_user"].id).order_by(Notification.id)
    ))
    assert types == [
        "ORDER_CONFIRMED", "PICKED_UP", "PROCESSING_STARTED", "READY_FOR_DELIVERY",
        "OUT_FOR_DELIVERY", "DELIVERED", "ORDER_COMPLETED",
    ]


def test_paid_before_delivered_completes_on_delivery(client, setup, picked_up) -> None:
    staff = setup["staff"]
    weigh(client, staff, picked_up, 5)
    delivery_slot(client, staff, picked_up)
    set_status(client, staff, picked_up, status="READY_FOR_DELIVERY")
    order = set_status(client, staff, picked_up, status="OUT_FOR_DELIVERY").json()

    assert pay(client, staff, order).json()["status"] == "OUT_FOR_DELIVERY"  # paid, not yet delivered
    assert set_status(client, staff, picked_up, status="DELIVERED").json()["status"] == "COMPLETED"


# ---------- Weight and the price approval rule ----------

def test_big_increase_needs_customer_approval_then_approve(client, db, setup, picked_up) -> None:
    """PRD test case 12: 8 kg -> $9.00 is +50%."""
    order = weigh(client, setup["staff"], picked_up, 8).json()
    assert order["status"] == "PRICE_APPROVAL_PENDING"
    assert order["final"]["total"] == "9.00"
    note = db.scalar(select(Notification).where(Notification.type == "PRICE_APPROVAL_NEEDED"))
    assert "$9.00 instead of $6.00" in note.message

    # The shop can't skip the customer's decision by setting PROCESSING itself.
    assert set_status(client, setup["staff"], picked_up, status="PROCESSING").status_code == 409

    r = client.post(f"/api/orders/{picked_up}/price-approval", headers=setup["customer"], json={"approve": True})
    assert r.status_code == 200 and r.json()["status"] == "PROCESSING"


def test_declined_price_cancels_and_charges_only_delivery(client, setup, picked_up) -> None:
    """PRD test case 14."""
    weigh(client, setup["staff"], picked_up, 8)
    r = client.post(f"/api/orders/{picked_up}/price-approval", headers=setup["customer"], json={"approve": False})
    order = r.json()
    assert order["status"] == "CANCELLED"
    assert order["payment"]["amount"] == "1.00" and order["payment"]["status"] == "PENDING"
    assert "declined the final price of $9.00" in order["cancel_reason"]

    # The shop collects the delivery fee when returning the laundry.
    assert pay(client, setup["staff"], order).json()["payment"]["status"] == "PAID"


def test_shop_records_customers_answer_given_by_phone(client, setup, picked_up) -> None:
    weigh(client, setup["staff"], picked_up, 8)
    r = client.post(
        f"/api/orders/{picked_up}/price-approval",
        headers=setup["staff"],
        json={"approve": True, "note": "Customer agreed by phone"},
    )
    assert r.json()["status"] == "PROCESSING"
    history = client.get(f"/api/orders/{picked_up}/history", headers=setup["staff"]).json()
    assert "Customer agreed by phone" in history[-1]["note"]


def test_corrected_weight_reapplies_the_rule(client, setup, picked_up) -> None:
    assert weigh(client, setup["staff"], picked_up, 8).json()["status"] == "PRICE_APPROVAL_PENDING"
    order = weigh(client, setup["staff"], picked_up, 6.04).json()  # typo fixed: 6.0 kg
    assert order["status"] == "PROCESSING"
    assert order["actual_weight"] == "6.00" and order["final"]["total"] == "7.00"


def test_minimum_weight_and_lower_price(client, setup, picked_up) -> None:
    """PRD test case 13: 2 kg is billed as 3 kg -> $4.00, lower than the estimate."""
    order = weigh(client, setup["staff"], picked_up, 2).json()
    assert order["status"] == "PROCESSING"
    assert order["final"]["billable_weight_kg"] == "3.00"
    assert order["final"]["total"] == "4.00" and order["price_difference"] == "-2.00"


def test_threshold_comes_from_platform_settings(client, db, setup, picked_up) -> None:
    db.add(PlatformSetting(key="price_approval_threshold_pct", value="50"))
    db.commit()
    # $9.00 is exactly +50%: not MORE than 50%, so no approval needed.
    assert weigh(client, setup["staff"], picked_up, 8).json()["status"] == "PROCESSING"


def test_threshold_changed_by_the_admin_applies_to_the_next_weighing(client, setup, picked_up, admin_headers) -> None:
    # 8 kg -> $9.00 on a $6.00 estimate: +50 %. Over the default 20 %, under a 60 % threshold.
    r = client.put("/api/admin/settings", headers=admin_headers, json={"price_approval_threshold_pct": 60})
    assert r.status_code == 200
    assert weigh(client, setup["staff"], picked_up, 8).json()["status"] == "PROCESSING"


def test_weight_only_after_pickup(client, setup) -> None:
    order_id = book(setup, client).json()["id"]
    r = weigh(client, setup["staff"], order_id, 5)
    assert r.status_code == 409 and r.json()["error"]["code"] == "WEIGHT_NOT_ALLOWED"


def test_price_approval_only_when_waiting(client, setup, picked_up) -> None:
    r = client.post(f"/api/orders/{picked_up}/price-approval", headers=setup["customer"], json={"approve": True})
    assert r.status_code == 409


def test_customer_cannot_weigh_or_mark_paid(client, setup, picked_up) -> None:
    assert weigh(client, setup["customer"], picked_up, 5).status_code == 403
    order = get(client, setup, picked_up)
    assert pay(client, setup["customer"], order).status_code == 403


# ---------- Cancellation (PRD 5.4) ----------

def test_cancel_pending_needs_reason_and_tells_the_shop(client, db, setup) -> None:
    """PRD test case 16."""
    order_id = book(setup, client).json()["id"]
    url = f"/api/orders/{order_id}/cancel"
    assert client.post(url, headers=setup["customer"], json={"reason": ""}).status_code == 422

    order = client.post(url, headers=setup["customer"], json={"reason": "Changed my mind"}).json()
    assert order["status"] == "CANCELLED" and order["cancel_reason"] == "Changed my mind"
    assert order["payment"]["status"] == "CANCELLED"
    assert db.scalar(select(Notification).where(Notification.type == "ORDER_CANCELLED")) is not None


def test_confirmed_order_needs_a_request_which_the_shop_approves(client, setup) -> None:
    order_id = book(setup, client).json()["id"]
    set_status(client, setup["staff"], order_id, status="CONFIRMED")

    direct = client.post(f"/api/orders/{order_id}/cancel", headers=setup["customer"], json={"reason": "Travel"})
    assert direct.status_code == 409

    r = client.post(f"/api/orders/{order_id}/cancellation-request", headers=setup["customer"], json={"reason": "Travel"})
    assert r.json()["status"] == "CANCELLATION_REQUESTED"

    r = client.post(f"/api/orders/{order_id}/cancellation-request/decision", headers=setup["staff"], json={"approve": True})
    order = r.json()
    assert order["status"] == "CANCELLED" and order["cancel_reason"] == "Travel"
    assert order["payment"]["status"] == "CANCELLED"


def test_shop_declines_cancellation_request(client, setup) -> None:
    order_id = book(setup, client).json()["id"]
    set_status(client, setup["staff"], order_id, status="CONFIRMED")
    client.post(f"/api/orders/{order_id}/cancellation-request", headers=setup["customer"], json={"reason": "Travel"})

    r = client.post(
        f"/api/orders/{order_id}/cancellation-request/decision",
        headers=setup["owner"],
        json={"approve": False, "note": "Driver already on the way"},
    )
    order = r.json()
    assert order["status"] == "CONFIRMED" and order["cancel_reason"] is None


def test_picked_up_order_cannot_be_cancelled(client, setup, picked_up) -> None:
    """PRD test case 17."""
    for path in ("cancel", "cancellation-request"):
        r = client.post(f"/api/orders/{picked_up}/{path}", headers=setup["customer"], json={"reason": "Too late"})
        assert r.status_code == 409, path


def test_other_customer_cannot_cancel(client, setup, make_user, login) -> None:
    order_id = book(setup, client).json()["id"]
    stranger = login(make_user())
    r = client.post(f"/api/orders/{order_id}/cancel", headers=stranger, json={"reason": "Not mine"})
    assert r.status_code == 404


# ---------- Delivery and payment rules ----------

def test_ready_needs_a_delivery_slot_and_processing_is_automatic(client, setup, picked_up) -> None:
    weigh(client, setup["staff"], picked_up, 5)
    r = set_status(client, setup["staff"], picked_up, status="READY_FOR_DELIVERY")
    assert r.status_code == 409 and r.json()["error"]["code"] == "DELIVERY_SLOT_REQUIRED"

    past = delivery_slot(client, setup["staff"], picked_up, hours_from_now=-5)
    assert past.status_code == 422


def test_cannot_pay_before_delivery_or_twice(client, setup, picked_up) -> None:
    order = weigh(client, setup["staff"], picked_up, 5).json()
    r = pay(client, setup["staff"], order)
    assert r.status_code == 409 and r.json()["error"]["code"] == "PAYMENT_NOT_DUE"

    delivery_slot(client, setup["staff"], picked_up)
    for status in ("READY_FOR_DELIVERY", "OUT_FOR_DELIVERY", "DELIVERED"):
        set_status(client, setup["staff"], picked_up, status=status)
    assert pay(client, setup["staff"], order).status_code == 200
    again = pay(client, setup["staff"], order)
    assert again.status_code == 409 and again.json()["error"]["code"] == "PAYMENT_ALREADY_SETTLED"


def test_other_shop_cannot_mark_payment(client, setup, picked_up, make_user, make_shop, login) -> None:
    other_owner = make_user(UserRole.SHOP_OWNER)
    make_shop(other_owner)
    order = get(client, setup, picked_up)
    assert pay(client, login(other_owner), order).status_code == 404


def test_customer_sees_payment(client, setup) -> None:
    order_id = book(setup, client).json()["id"]
    r = client.get(f"/api/orders/{order_id}/payment", headers=setup["customer"])
    assert r.status_code == 200 and r.json()["amount"] == "6.00"


def test_suspended_shop_finishes_orders_in_progress(client, db, setup, picked_up) -> None:
    """PRD test case 23: no new bookings, but existing orders can still be completed."""
    setup["shop"].status = ShopStatus.SUSPENDED
    db.commit()

    staff = setup["staff"]
    weigh(client, staff, picked_up, 5)
    delivery_slot(client, staff, picked_up)
    for status in ("READY_FOR_DELIVERY", "OUT_FOR_DELIVERY", "DELIVERED"):
        assert set_status(client, staff, picked_up, status=status).status_code == 200
    assert pay(client, staff, get(client, setup, picked_up)).json()["status"] == "COMPLETED"
