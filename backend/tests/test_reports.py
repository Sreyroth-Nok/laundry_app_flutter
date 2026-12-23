"""Shop reports (FR-54) and the platform dashboard (FR-55)."""

from datetime import datetime, timedelta

from sqlalchemy import update

from app.core.timeutil import now_local
from app.db.base import utc_now
from app.models import Order, Payment
from app.models.enums import ShopStatus, UserRole
from tests.helpers import book, complete_order, set_status


def report(client, headers, query=""):
    return client.get(f"/api/my-shop/reports{query}", headers=headers)


# ---------- Shop report ----------

def test_shop_report_counts_orders_money_and_kg(client, setup) -> None:
    complete_order(setup, client, weight=5)  # $6.00
    complete_order(setup, client, weight=6)  # $7.00
    book(setup, client)  # still PENDING, unpaid

    r = report(client, setup["owner"])
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["orders_total"] == 3
    assert body["orders_by_status"]["COMPLETED"] == 2 and body["orders_by_status"]["PENDING"] == 1
    assert body["orders_by_status"]["CANCELLED"] == 0  # every status is listed
    assert body["paid_revenue"] == "13.00"
    assert body["completed_orders"] == 2
    assert body["kg_processed"] == "11.00"

    days = body["revenue_per_day"]
    assert len(days) == 30 and days[-1]["date"] == str(now_local().date())
    assert days[-1] == {"date": str(now_local().date()), "paid_orders": 2, "revenue": "13.00"}
    assert all(d["revenue"] == "0.00" for d in days[:-1])  # gaps filled with zeros


def test_money_counts_on_the_day_cash_was_collected(client, db, setup) -> None:
    order_id = complete_order(setup, client)
    three_days_ago = utc_now() - timedelta(days=3)
    db.execute(update(Payment).where(Payment.order_id == order_id).values(paid_at=three_days_ago))
    db.commit()

    days = {d["date"]: d["revenue"] for d in report(client, setup["owner"]).json()["revenue_per_day"]}
    assert days[str((now_local() - timedelta(days=3)).date())] == "6.00"
    assert days[str(now_local().date())] == "0.00"


def test_date_range_filters_and_validation(client, setup) -> None:
    complete_order(setup, client)
    old = report(client, setup["owner"], "?from=2025-01-01&to=2025-01-31").json()
    assert old["orders_total"] == 0 and old["paid_revenue"] == "0.00" and len(old["revenue_per_day"]) == 31

    assert report(client, setup["owner"], "?from=2025-02-01&to=2025-01-01").status_code == 422
    assert report(client, setup["owner"], "?from=2024-01-01&to=2025-12-31").status_code == 422  # > 366 days


def test_report_is_owner_only_and_own_shop_only(client, setup, make_user, make_shop, login) -> None:
    complete_order(setup, client)
    assert report(client, setup["staff"]).status_code == 403
    assert report(client, setup["customer"]).status_code == 403

    other_owner = make_user(UserRole.SHOP_OWNER)
    make_shop(other_owner)
    other = report(client, login(other_owner)).json()
    assert other["orders_total"] == 0 and other["paid_revenue"] == "0.00"


# ---------- Platform dashboard ----------

def test_dashboard_totals(client, db, setup, admin_headers, make_shop) -> None:
    make_shop(status=ShopStatus.PENDING)
    complete_order(setup, client)  # value $6.00, paid
    weighed = book(setup, client).json()["id"]
    rejected = book(setup, client).json()["id"]
    set_status(client, setup["staff"], rejected, status="REJECTED", reason="Busy")
    db.execute(update(Order).where(Order.id == weighed).values(final_total=7))  # counts its final price
    db.commit()

    r = client.get("/api/admin/dashboard", headers=admin_headers)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["shops_by_status"] == {"PENDING": 1, "APPROVED": 1, "REJECTED": 0, "SUSPENDED": 0}
    assert body["customers_total"] == 1 and body["new_customers"] == 1
    assert body["orders_total"] == 3 and body["orders_by_status"]["REJECTED"] == 1
    assert body["order_value"] == "13.00"  # 6 + 7; the rejected order is left out
    assert body["paid_revenue"] == "6.00"
    assert body["value_per_day"][-1] == {"date": str(now_local().date()), "orders": 2, "value": "13.00"}


def test_days_are_cambodian_days(client, db, setup, admin_headers) -> None:
    """23:30 UTC on 1 Dec is 06:30 on 2 Dec in Phnom Penh."""
    order_id = book(setup, client).json()["id"]
    db.execute(update(Order).where(Order.id == order_id).values(created_at=datetime(2026, 12, 1, 23, 30)))
    db.commit()

    body = client.get("/api/admin/dashboard?from=2026-12-01&to=2026-12-02", headers=admin_headers).json()
    assert [(d["date"], d["orders"]) for d in body["value_per_day"]] == [("2026-12-01", 0), ("2026-12-02", 1)]

    only_first = client.get("/api/admin/dashboard?from=2026-12-01&to=2026-12-01", headers=admin_headers).json()
    assert only_first["orders_total"] == 0


def test_dashboard_is_admin_only(client, setup) -> None:
    for headers in (setup["owner"], setup["staff"], setup["customer"]):
        assert client.get("/api/admin/dashboard", headers=headers).status_code == 403
    assert client.get("/api/admin/dashboard").status_code == 401
