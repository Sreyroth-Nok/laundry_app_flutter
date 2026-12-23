"""Reviews and shop ratings (PRD 4.10, FR-49 to FR-53)."""

from datetime import datetime, timedelta
from decimal import ROUND_HALF_UP, Decimal

from sqlalchemy import Select, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.db.base import utc_now
from app.models import Order, OrderStatusHistory, Review, Shop, ShopMember, User
from app.models.enums import OrderStatus
from app.schemas.review import AdminReviewOut, ReviewIn, ReviewOut, ShopReviewOut
from app.services.notification_service import notify

REVIEW_WINDOW = timedelta(days=30)


def short_name(full_name: str) -> str:
    """'Sok Dara' -> 'Sok D.'  Privacy: the public never sees full names."""
    parts = full_name.split()
    if len(parts) < 2:
        return parts[0] if parts else "Customer"
    return f"{parts[0]} {parts[-1][0]}."


# ---------- Can this order be reviewed? ----------

def completed_at(db: Session, order_id: int) -> datetime | None:
    """When the order became COMPLETED, from the timeline (naive UTC)."""
    return db.scalar(
        select(func.max(OrderStatusHistory.created_at)).where(
            OrderStatusHistory.order_id == order_id,
            OrderStatusHistory.to_status == OrderStatus.COMPLETED,
        )
    )


def can_review(db: Session, order: Order) -> bool:
    if order.status != OrderStatus.COMPLETED:
        return False
    if db.scalar(select(Review.id).where(Review.order_id == order.id)) is not None:
        return False
    done = completed_at(db, order.id)
    return done is not None and utc_now() <= done + REVIEW_WINDOW


# ---------- Create ----------

def create_review(db: Session, customer: User, order_id: int, data: ReviewIn) -> Review:
    order = db.scalar(
        select(Order).where(Order.id == order_id, Order.customer_id == customer.id).with_for_update()
    )
    if order is None:
        raise AppError(404, "ORDER_NOT_FOUND", "Order not found.")
    if order.status != OrderStatus.COMPLETED:
        raise AppError(409, "ORDER_NOT_COMPLETED", "You can review an order once it is completed.")
    if db.scalar(select(Review.id).where(Review.order_id == order.id)) is not None:
        raise AppError(409, "ALREADY_REVIEWED", "You have already reviewed this order.")
    done = completed_at(db, order.id)
    if done is None or utc_now() > done + REVIEW_WINDOW:
        raise AppError(409, "REVIEW_WINDOW_CLOSED", "Reviews can be left within 30 days of completion.")

    review = Review(
        order_id=order.id,
        customer_id=customer.id,
        shop_id=order.shop_id,
        rating=data.rating,
        comment=data.comment,
        is_hidden=False,
    )
    db.add(review)
    try:
        db.flush()
    except IntegrityError:  # the unique key on order_id: a double tap got here first
        db.rollback()
        raise AppError(409, "ALREADY_REVIEWED", "You have already reviewed this order.") from None

    recalculate_rating(db, order.shop_id)
    stars = "★" * data.rating + "☆" * (5 - data.rating)
    for member_id in db.scalars(select(ShopMember.user_id).where(ShopMember.shop_id == order.shop_id)):
        notify(db, member_id, "NEW_REVIEW", "New review",
               f"{order.order_number}: {stars}" + (f" \"{data.comment}\"" if data.comment else ""),
               order_id=order.id, shop_id=order.shop_id)
    db.commit()
    return review


def recalculate_rating(db: Session, shop_id: int) -> None:
    """FR-52/53: recount from the reviews themselves (hidden ones don't count).

    Recounting instead of "add 1 to the count" means the numbers can never drift,
    even if a review is hidden, shown again, or two reviews arrive at once
    (the shop row is locked while counting)."""
    shop = db.scalar(select(Shop).where(Shop.id == shop_id).with_for_update())
    avg, count = db.execute(
        select(func.avg(Review.rating), func.count(Review.id)).where(
            Review.shop_id == shop_id, Review.is_hidden.is_(False)
        )
    ).one()
    shop.review_count = count
    shop.avg_rating = Decimal(avg).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP) if count else Decimal("0")


# ---------- Super Admin ----------

def set_hidden(db: Session, review_id: int, hidden: bool) -> Review:
    review = db.get(Review, review_id)
    if review is None:
        raise AppError(404, "REVIEW_NOT_FOUND", "Review not found.")
    review.is_hidden = hidden
    db.flush()
    recalculate_rating(db, review.shop_id)
    db.commit()
    return review


# ---------- Lists ----------

def _base() -> Select:
    return (
        select(Review, User.name, Order.order_number, Shop.name)
        .join(User, User.id == Review.customer_id)
        .join(Order, Order.id == Review.order_id)
        .join(Shop, Shop.id == Review.shop_id)
    )


def _page(db: Session, stmt: Select, offset: int, limit: int):
    total = db.scalar(select(func.count()).select_from(stmt.subquery())) or 0
    rows = db.execute(stmt.order_by(Review.created_at.desc(), Review.id.desc()).offset(offset).limit(limit)).all()
    return rows, total


def list_public(db: Session, shop_id: int, *, offset: int, limit: int) -> tuple[list[ReviewOut], int]:
    stmt = _base().where(Review.shop_id == shop_id, Review.is_hidden.is_(False))
    rows, total = _page(db, stmt, offset, limit)
    return [
        ReviewOut(id=r.id, rating=r.rating, comment=r.comment, customer_name=short_name(name), created_at=r.created_at)
        for r, name, _num, _shop in rows
    ], total


def list_for_shop(db: Session, shop: Shop, *, offset: int, limit: int) -> tuple[list[ShopReviewOut], int]:
    rows, total = _page(db, _base().where(Review.shop_id == shop.id), offset, limit)
    return [
        ShopReviewOut(
            id=r.id, rating=r.rating, comment=r.comment, customer_name=short_name(name),
            created_at=r.created_at, order_number=number, is_hidden=r.is_hidden,
        )
        for r, name, number, _shop in rows
    ], total


def _admin_out(r: Review, name: str, number: str, shop_name: str) -> AdminReviewOut:
    return AdminReviewOut(
        id=r.id, rating=r.rating, comment=r.comment, shop_id=r.shop_id, shop_name=shop_name,
        customer_id=r.customer_id, customer_name=name, order_number=number,
        is_hidden=r.is_hidden, created_at=r.created_at,
    )


def get_admin_review(db: Session, review_id: int) -> AdminReviewOut:
    row = db.execute(_base().where(Review.id == review_id)).one_or_none()
    if row is None:
        raise AppError(404, "REVIEW_NOT_FOUND", "Review not found.")
    return _admin_out(*row)


def list_admin(db: Session, *, shop_id: int | None, hidden: bool | None, max_rating: int | None,
               offset: int, limit: int) -> tuple[list[AdminReviewOut], int]:
    stmt = _base()
    if shop_id is not None:
        stmt = stmt.where(Review.shop_id == shop_id)
    if hidden is not None:
        stmt = stmt.where(Review.is_hidden.is_(hidden))
    if max_rating is not None:
        stmt = stmt.where(Review.rating <= max_rating)
    rows, total = _page(db, stmt, offset, limit)
    return [_admin_out(*row) for row in rows], total
