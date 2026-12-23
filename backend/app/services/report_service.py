"""Shop reports (FR-54) and the platform dashboard (FR-55).

The database stores UTC, but a "day" in a report must be a Cambodian day:
an order booked at 23:30 UTC on the 1st is booked on the 2nd in Phnom Penh.
So every per-day grouping shifts the time by +7 hours before taking the date.
"""

from dataclasses import dataclass
from datetime import date, timedelta
from decimal import Decimal

from sqlalchemy import ColumnElement, case, func, literal_column, select
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.core.timeutil import local_day_start_db, now_local
from app.models import Order, Payment, Shop, User
from app.models.enums import OrderStatus, PaymentStatus, ShopStatus, UserRole
from app.schemas.report import AdminDashboardOut, RevenueDay, ShopReportOut, ValueDay

DEFAULT_DAYS = 30
MAX_DAYS = 366
ZERO = Decimal("0.00")


@dataclass(frozen=True)
class DateRange:
    """Cambodian calendar days, both ends included."""

    start: date
    end: date

    @property
    def db_from(self):  # naive UTC, inclusive
        return local_day_start_db(self.start)

    @property
    def db_to(self):  # naive UTC, exclusive
        return local_day_start_db(self.end + timedelta(days=1))

    def days(self) -> list[date]:
        return [self.start + timedelta(days=i) for i in range((self.end - self.start).days + 1)]

    def contains(self, column) -> ColumnElement[bool]:
        return (column >= self.db_from) & (column < self.db_to)


def resolve_range(date_from: date | None, date_to: date | None) -> DateRange:
    """Default: the last 30 days including today."""
    end = date_to or now_local().date()
    start = date_from or end - timedelta(days=DEFAULT_DAYS - 1)
    if start > end:
        raise AppError(422, "VALIDATION_ERROR", "'from' must be on or before 'to'.")
    if (end - start).days + 1 > MAX_DAYS:
        raise AppError(422, "VALIDATION_ERROR", f"A report can cover at most {MAX_DAYS} days.")
    return DateRange(start, end)


def local_date(column) -> ColumnElement[date]:
    """DATE(TIMESTAMPADD(HOUR, 7, column)): the Cambodian calendar day of a UTC timestamp.
    A fixed +7 is exact because Cambodia has no daylight saving time."""
    return func.date(func.timestampadd(literal_column("HOUR"), 7, column))


def _by_status(db: Session, stmt, statuses) -> dict[str, int]:
    """Every status appears, with 0 when there are none, so charts don't have gaps."""
    counts = {str(s): 0 for s in statuses}
    for status, count in db.execute(stmt).all():
        counts[status] = count
    return counts


# ---------- Shop report ----------

def shop_report(db: Session, shop: Shop, rng: DateRange) -> ShopReportOut:
    orders_by_status = _by_status(
        db,
        select(Order.status, func.count()).where(Order.shop_id == shop.id, rng.contains(Order.created_at))
        .group_by(Order.status),
        OrderStatus,
    )

    paid = (Payment.payment_status == PaymentStatus.PAID) & rng.contains(Payment.paid_at)
    day = local_date(Payment.paid_at).label("day")
    per_day = {
        d: (n, amount)
        for d, n, amount in db.execute(
            select(day, func.count(), func.coalesce(func.sum(Payment.amount), 0))
            .join(Order, Order.id == Payment.order_id)
            .where(Order.shop_id == shop.id, paid)
            .group_by(day)
        ).all()
    }

    completed, kg = db.execute(
        select(func.count(), func.coalesce(func.sum(Order.actual_weight), 0))
        .select_from(Payment)
        .join(Order, Order.id == Payment.order_id)
        .where(Order.shop_id == shop.id, paid, Order.status == OrderStatus.COMPLETED)
    ).one()

    revenue_days = [
        RevenueDay(date=d, paid_orders=per_day.get(d, (0, ZERO))[0], revenue=Decimal(per_day.get(d, (0, ZERO))[1]))
        for d in rng.days()
    ]
    return ShopReportOut(
        date_from=rng.start,
        date_to=rng.end,
        orders_total=sum(orders_by_status.values()),
        orders_by_status=orders_by_status,
        paid_revenue=sum((r.revenue for r in revenue_days), ZERO),
        completed_orders=completed,
        kg_processed=Decimal(kg),
        revenue_per_day=revenue_days,
    )


# ---------- Platform dashboard ----------

def admin_dashboard(db: Session, rng: DateRange) -> AdminDashboardOut:
    shops_by_status = _by_status(db, select(Shop.status, func.count()).group_by(Shop.status), ShopStatus)

    customers_total, new_customers = db.execute(
        select(
            func.count(),
            func.coalesce(func.sum(case((rng.contains(User.created_at), 1), else_=0)), 0),
        ).where(User.role == UserRole.CUSTOMER)
    ).one()

    orders_by_status = _by_status(
        db,
        select(Order.status, func.count()).where(rng.contains(Order.created_at)).group_by(Order.status),
        OrderStatus,
    )

    # The value of an order: its final price once weighed, otherwise its estimate.
    value = func.coalesce(Order.final_total, Order.estimated_total)
    live = Order.status.not_in([OrderStatus.REJECTED, OrderStatus.CANCELLED])
    day = local_date(Order.created_at).label("day")
    per_day = {
        d: (n, amount)
        for d, n, amount in db.execute(
            select(day, func.count(), func.coalesce(func.sum(value), 0))
            .where(rng.contains(Order.created_at), live)
            .group_by(day)
        ).all()
    }

    paid_revenue = db.scalar(
        select(func.coalesce(func.sum(Payment.amount), 0)).where(
            Payment.payment_status == PaymentStatus.PAID, rng.contains(Payment.paid_at)
        )
    )

    value_days = [
        ValueDay(date=d, orders=per_day.get(d, (0, ZERO))[0], value=Decimal(per_day.get(d, (0, ZERO))[1]))
        for d in rng.days()
    ]
    return AdminDashboardOut(
        date_from=rng.start,
        date_to=rng.end,
        shops_by_status=shops_by_status,
        customers_total=customers_total,
        new_customers=int(new_customers),
        orders_total=sum(orders_by_status.values()),
        orders_by_status=orders_by_status,
        order_value=sum((v.value for v in value_days), ZERO),
        paid_revenue=Decimal(paid_revenue),
        value_per_day=value_days,
    )
