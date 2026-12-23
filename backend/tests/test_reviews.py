"""Reviews and ratings (PRD 4.10, test cases 24-25)."""

from datetime import timedelta

from sqlalchemy import select, update

from app.db.base import utc_now
from app.models import Notification, OrderStatusHistory, Shop
from app.models.enums import UserRole
from app.services.review_service import short_name
from tests.helpers import book, complete_order


def review(client, s, order_id, rating=5, comment="Very clean, on time"):
    return client.post(
        f"/api/orders/{order_id}/review", headers=s["customer"], json={"rating": rating, "comment": comment}
    )


def shop_rating(db, shop_id) -> tuple[str, int]:
    # Read what the API saved, not what this test session remembers:
    # 1. end any open transaction (MariaDB's REPEATABLE READ keeps showing a
    #    transaction the data as it was at its first read)
    # 2. drop cached objects (this session keeps them after commit)
    db.rollback()
    db.expire_all()
    shop = db.get(Shop, shop_id)
    return str(shop.avg_rating), shop.review_count


# ---------- Writing a review ----------

def test_review_completed_order_updates_rating_and_shows_publicly(client, db, setup) -> None:
    """PRD test case 24."""
    order_id = complete_order(setup, client)
    assert client.get(f"/api/orders/{order_id}", headers=setup["customer"]).json()["can_review"] is True

    r = review(client, setup, order_id, 4)
    assert r.status_code == 201, r.text
    assert shop_rating(db, setup["shop"].id) == ("4.00", 1)

    public = client.get(f"/api/shops/{setup['shop'].id}/reviews").json()
    assert public["total"] == 1
    item = public["items"][0]
    assert item["rating"] == 4 and item["comment"] == "Very clean, on time"
    assert item["customer_name"] == short_name(setup["customer_user"].name)
    assert "phone" not in item

    detail = client.get(f"/api/shops/{setup['shop'].id}").json()
    assert detail["avg_rating"] == "4.00" and detail["review_count"] == 1
    assert [x["rating"] for x in detail["recent_reviews"]] == [4]

    assert client.get(f"/api/orders/{order_id}", headers=setup["customer"]).json()["can_review"] is False
    note = db.scalar(select(Notification).where(Notification.type == "NEW_REVIEW"))
    assert note.user_id in {setup["shop"].owner_id, setup["staff_user"].id}
    assert "★★★★☆" in note.message


def test_only_one_review_per_order(client, setup) -> None:
    """PRD test case 25."""
    order_id = complete_order(setup, client)
    review(client, setup, order_id)
    again = review(client, setup, order_id, 1, "Changed my mind")
    assert again.status_code == 409 and again.json()["error"]["code"] == "ALREADY_REVIEWED"


def test_average_is_recounted_and_rounded(client, db, setup) -> None:
    for rating in (5, 4, 4):
        review(client, setup, complete_order(setup, client), rating)
    assert shop_rating(db, setup["shop"].id) == ("4.33", 3)  # 13 / 3 = 4.333...


def test_cannot_review_before_completion(client, setup) -> None:
    order_id = book(setup, client).json()["id"]
    r = review(client, setup, order_id)
    assert r.status_code == 409 and r.json()["error"]["code"] == "ORDER_NOT_COMPLETED"


def test_review_window_closes_after_30_days(client, db, setup) -> None:
    order_id = complete_order(setup, client)
    db.execute(
        update(OrderStatusHistory)
        .where(OrderStatusHistory.order_id == order_id, OrderStatusHistory.to_status == "COMPLETED")
        .values(created_at=utc_now() - timedelta(days=31))
    )
    db.commit()
    assert client.get(f"/api/orders/{order_id}", headers=setup["customer"]).json()["can_review"] is False
    r = review(client, setup, order_id)
    assert r.status_code == 409 and r.json()["error"]["code"] == "REVIEW_WINDOW_CLOSED"


def test_only_the_customer_who_ordered_can_review(client, setup, make_user, login) -> None:
    order_id = complete_order(setup, client)
    stranger = login(make_user())
    r = client.post(f"/api/orders/{order_id}/review", headers=stranger, json={"rating": 1})
    assert r.status_code == 404
    r = client.post(f"/api/orders/{order_id}/review", headers=setup["owner"], json={"rating": 5})
    assert r.status_code == 403  # shops can't review themselves


def test_rating_and_comment_validation(client, setup) -> None:
    order_id = complete_order(setup, client)
    for bad in (0, 6):
        assert review(client, setup, order_id, bad).status_code == 422
    r = review(client, setup, order_id, 5, "   ")
    assert r.status_code == 201 and r.json()["comment"] is None


def test_short_name() -> None:
    assert short_name("Sok Dara") == "Sok D."
    assert short_name("Chan Sopheak Mony") == "Chan M."
    assert short_name("Vanna") == "Vanna"


# ---------- Moderation (FR-53) ----------

def test_hidden_review_leaves_page_and_average(client, db, setup, admin_headers) -> None:
    review(client, setup, complete_order(setup, client), 5)
    bad_id = review(client, setup, complete_order(setup, client), 1, "Spam spam").json()["id"]
    assert shop_rating(db, setup["shop"].id) == ("3.00", 2)

    r = client.patch(f"/api/admin/reviews/{bad_id}/hidden", headers=admin_headers, json={"hidden": True})
    assert r.status_code == 200 and r.json()["is_hidden"] is True
    assert shop_rating(db, setup["shop"].id) == ("5.00", 1)
    assert [x["rating"] for x in client.get(f"/api/shops/{setup['shop'].id}/reviews").json()["items"]] == [5]

    own = client.get("/api/my-shop/reviews", headers=setup["owner"]).json()
    assert own["total"] == 2 and any(x["is_hidden"] for x in own["items"])

    client.patch(f"/api/admin/reviews/{bad_id}/hidden", headers=admin_headers, json={"hidden": False})
    assert shop_rating(db, setup["shop"].id) == ("3.00", 2)


def test_admin_finds_bad_reviews_and_only_admin_moderates(client, setup, admin_headers, make_user, login) -> None:
    review(client, setup, complete_order(setup, client), 5)
    bad_id = review(client, setup, complete_order(setup, client), 2).json()["id"]

    low = client.get("/api/admin/reviews?max_rating=2", headers=admin_headers).json()
    assert [x["id"] for x in low["items"]] == [bad_id]
    assert low["items"][0]["customer_name"] == setup["customer_user"].name  # admin sees full name

    for headers in (setup["owner"], setup["customer"], login(make_user(UserRole.SHOP_STAFF))):
        r = client.patch(f"/api/admin/reviews/{bad_id}/hidden", headers=headers, json={"hidden": True})
        assert r.status_code == 403
    assert client.patch("/api/admin/reviews/999999/hidden", headers=admin_headers, json={"hidden": True}).status_code == 404


def test_reviews_of_hidden_shop_are_404(client, make_shop) -> None:
    from app.models.enums import ShopStatus

    pending = make_shop(status=ShopStatus.PENDING)
    assert client.get(f"/api/shops/{pending.id}/reviews").status_code == 404
