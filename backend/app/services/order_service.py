"""Booking and order access (PRD 4.5, 4.6, 7.1)."""

import secrets
from datetime import date, timedelta

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.core.errors import AppError
from app.core.geo import haversine_km
from app.core.timeutil import from_db, local_day_start_db, now_local, to_db
from app.models import Order, OrderStatusHistory, Payment, Service, Shop, ShopMember, User
from app.models.enums import OrderStatus, PaymentMethod, PaymentStatus, UserRole
from app.schemas.order import (
    OrderCreate,
    OrderOut,
    OrderSummaryOut,
    PartyOut,
    PaymentOut,
    PriceBreakdownOut,
    StatusHistoryOut,
)
from app.services import address_service, pricing, review_service, slot_service
from app.services.discovery_service import visible_to_customers
from app.services.notification_service import notify

_ORDER_CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"  # no 0/O, 1/I: easy to read aloud


# ---------- Price quote ----------

def _bookable_service(db: Session, service_id: int) -> tuple[Service, Shop]:
    service = db.get(Service, service_id)
    if service is None or not service.is_active:
        raise AppError(404, "SERVICE_NOT_FOUND", "Service not found.")
    shop = db.scalar(
        select(Shop)
        .where(Shop.id == service.shop_id, visible_to_customers())
        .options(selectinload(Shop.opening_hours))
    )
    if shop is None:  # pending, rejected or suspended (PRD 5.1 rule 6-7)
        raise AppError(409, "SHOP_NOT_ACCEPTING_ORDERS", "This shop is not accepting orders.")
    return service, shop


def quote(db: Session, service_id: int, estimated_weight) -> tuple[Service, pricing.PriceBreakdown]:
    service, shop = _bookable_service(db, service_id)
    return service, pricing.calculate(estimated_weight, service.price_per_kg, shop.min_weight_kg, shop.delivery_fee)


# ---------- Create ----------

def _new_order_number() -> str:
    code = "".join(secrets.choice(_ORDER_CODE_CHARS) for _ in range(6))
    return f"WM-{now_local():%Y%m%d}-{code}"


def _find_by_key(db: Session, customer_id: int, key: str) -> Order | None:
    return db.scalar(select(Order).where(Order.customer_id == customer_id, Order.idempotency_key == key))


def _same_request(order: Order, data: OrderCreate) -> bool:
    return (
        order.service_id == data.service_id
        and order.estimated_weight == data.estimated_weight
        and order.pickup_slot_start == to_db(data.pickup_slot_start)
    )


def _replay(order: Order, data: OrderCreate) -> Order:
    if not _same_request(order, data):
        raise AppError(
            409,
            "IDEMPOTENCY_KEY_REUSED",
            "This Idempotency-Key was already used for a different order. Use a new key.",
        )
    return order


def create_order(db: Session, customer: User, data: OrderCreate, idempotency_key: str) -> tuple[Order, bool]:
    """Returns (order, created). created is False when the same request was sent again (FR-28)."""
    existing = _find_by_key(db, customer.id, idempotency_key)
    if existing is not None:
        return _replay(existing, data), False

    service, shop = _bookable_service(db, data.service_id)
    pickup = address_service.get_own_address(db, customer, data.pickup_address_id)
    delivery = address_service.get_own_address(db, customer, data.delivery_address_id)
    for kind, address in (("Pickup", pickup), ("Delivery", delivery)):
        distance = haversine_km(address.latitude, address.longitude, shop.latitude, shop.longitude)
        if distance > float(shop.service_radius_km):
            raise AppError(
                422,
                "OUTSIDE_SERVICE_AREA",
                f"{kind} address is {distance:.1f} km away; this shop serves up to {shop.service_radius_km} km.",
            )
    slot_start, slot_end = slot_service.find_slot(shop.opening_hours, data.pickup_slot_start, now_local())
    estimate = pricing.calculate(data.estimated_weight, service.price_per_kg, shop.min_weight_kg, shop.delivery_fee)

    for _attempt in range(3):  # retry only if the random order number collides
        order = Order(
            order_number=_new_order_number(),
            idempotency_key=idempotency_key,
            customer_id=customer.id,
            shop_id=shop.id,
            service_id=service.id,
            # FR-27: copies, so later changes to the shop, service or address don't alter this order
            service_name=service.name,
            price_per_kg=service.price_per_kg,
            min_weight_kg=shop.min_weight_kg,
            delivery_fee=shop.delivery_fee,
            pickup_address=pickup.address_detail,
            pickup_latitude=pickup.latitude,
            pickup_longitude=pickup.longitude,
            delivery_address=delivery.address_detail,
            delivery_latitude=delivery.latitude,
            delivery_longitude=delivery.longitude,
            estimated_weight=data.estimated_weight,
            estimated_total=estimate.total,
            pickup_slot_start=to_db(slot_start),
            pickup_slot_end=to_db(slot_end),
            status=OrderStatus.PENDING,
            notes=data.notes.strip() if data.notes else None,
        )
        db.add(order)
        try:
            db.flush()
            break
        except IntegrityError:
            db.rollback()
            # Two identical requests at the same moment: the other one won, return it.
            existing = _find_by_key(db, customer.id, idempotency_key)
            if existing is not None:
                return _replay(existing, data), False
            # Otherwise the order number collided: try another.
    else:
        raise AppError(503, "SERVICE_UNAVAILABLE", "Could not create the order. Please try again.")

    db.add(OrderStatusHistory(order_id=order.id, from_status=None, to_status=OrderStatus.PENDING, changed_by=customer.id))
    db.add(
        Payment(
            order_id=order.id,
            amount=estimate.total,  # updated to the final total once the laundry is weighed
            payment_method=PaymentMethod.COD,
            payment_status=PaymentStatus.PENDING,
        )
    )
    for member_id in db.scalars(select(ShopMember.user_id).where(ShopMember.shop_id == shop.id)):
        notify(
            db, member_id, "NEW_ORDER", "New order",
            f"{order.order_number}: {service.name}, about {data.estimated_weight} kg. "
            f"Pickup {_slot_text(order)}.",
            order_id=order.id, shop_id=shop.id,
        )
    db.commit()
    return order, True


# ---------- Read ----------

def get_order_for_user(db: Session, user: User, order_id: int) -> Order:
    """The customer who placed it, a member of its shop, or a Super Admin (read-only).
    Anyone else gets 404, as if the order did not exist (PRD test cases 19, 21)."""
    order = db.get(Order, order_id)
    if order is not None:
        if user.role == UserRole.SUPER_ADMIN or order.customer_id == user.id:
            return order
        if user.role in (UserRole.SHOP_OWNER, UserRole.SHOP_STAFF):
            is_member = db.scalar(
                select(ShopMember.id).where(ShopMember.shop_id == order.shop_id, ShopMember.user_id == user.id)
            )
            if is_member is not None:
                return order
    raise AppError(404, "ORDER_NOT_FOUND", "Order not found.")


def _summaries(db: Session, stmt, offset: int, limit: int) -> tuple[list[OrderSummaryOut], int]:
    total = db.scalar(select(func.count()).select_from(stmt.subquery())) or 0
    orders = db.scalars(
        stmt.options(selectinload(Order.shop), selectinload(Order.customer))
        .order_by(Order.created_at.desc(), Order.id.desc())
        .offset(offset)
        .limit(limit)
    ).all()
    items = [
        OrderSummaryOut(
            id=o.id,
            order_number=o.order_number,
            status=o.status,
            shop_name=o.shop.name,
            customer_name=o.customer.name,
            service_name=o.service_name,
            estimated_weight=o.estimated_weight,
            estimated_total=o.estimated_total,
            final_total=o.final_total,
            pickup_slot_start=o.pickup_slot_start,
            pickup_slot_end=o.pickup_slot_end,
            created_at=o.created_at,
        )
        for o in orders
    ]
    return items, total


def list_customer_orders(db: Session, customer: User, *, status: OrderStatus | None, offset: int, limit: int):
    stmt = select(Order).where(Order.customer_id == customer.id)
    if status is not None:
        stmt = stmt.where(Order.status == status)
    return _summaries(db, stmt, offset, limit)


def list_shop_orders(
    db: Session,
    shop: Shop,
    *,
    status: OrderStatus | None,
    date_from: date | None,
    date_to: date | None,
    offset: int,
    limit: int,
):
    """date_from/date_to are Cambodian calendar days of the booking, both included."""
    stmt = select(Order).where(Order.shop_id == shop.id)
    if status is not None:
        stmt = stmt.where(Order.status == status)
    if date_from is not None:
        stmt = stmt.where(Order.created_at >= local_day_start_db(date_from))
    if date_to is not None:
        stmt = stmt.where(Order.created_at < local_day_start_db(date_to + timedelta(days=1)))
    return _summaries(db, stmt, offset, limit)


def list_all_orders(
    db: Session,
    *,
    shop_id: int | None,
    status: OrderStatus | None,
    q: str | None,
    date_from: date | None,
    date_to: date | None,
    offset: int,
    limit: int,
):
    """Super Admin, read-only (PRD 3.4): every shop's orders."""
    stmt = select(Order)
    if shop_id is not None:
        stmt = stmt.where(Order.shop_id == shop_id)
    if status is not None:
        stmt = stmt.where(Order.status == status)
    if q:
        stmt = stmt.where(Order.order_number.contains(q.strip().upper(), autoescape=True))
    if date_from is not None:
        stmt = stmt.where(Order.created_at >= local_day_start_db(date_from))
    if date_to is not None:
        stmt = stmt.where(Order.created_at < local_day_start_db(date_to + timedelta(days=1)))
    return _summaries(db, stmt, offset, limit)


# ---------- Helpers ----------

def _slot_text(order: Order) -> str:
    start, end = from_db(order.pickup_slot_start), from_db(order.pickup_slot_end)
    return f"{start:%a %d %b}, {start:%H:%M}-{end:%H:%M}"



# ---------- Output ----------

def breakdown_out(b: pricing.PriceBreakdown) -> PriceBreakdownOut:
    return PriceBreakdownOut(
        weight_kg=b.weight_kg,
        billable_weight_kg=b.billable_weight_kg,
        price_per_kg=b.price_per_kg,
        subtotal=b.subtotal,
        delivery_fee=b.delivery_fee,
        total=b.total,
    )


def to_out(db: Session, order: Order) -> OrderOut:
    """Prices are recalculated from the copied values, so the breakdown always matches the order."""
    def calc(weight):
        return breakdown_out(pricing.calculate(weight, order.price_per_kg, order.min_weight_kg, order.delivery_fee))

    payment = db.scalar(select(Payment).where(Payment.order_id == order.id))
    return OrderOut(
        id=order.id,
        order_number=order.order_number,
        status=order.status,
        shop=PartyOut(id=order.shop.id, name=order.shop.name, phone=order.shop.phone),
        customer=PartyOut(id=order.customer.id, name=order.customer.name, phone=order.customer.phone),
        service_id=order.service_id,
        service_name=order.service_name,
        estimated_weight=order.estimated_weight,
        actual_weight=order.actual_weight,
        estimate=calc(order.estimated_weight),
        final=calc(order.actual_weight) if order.actual_weight is not None else None,
        price_difference=(order.final_total - order.estimated_total) if order.final_total is not None else None,
        pickup={"address": order.pickup_address, "latitude": order.pickup_latitude, "longitude": order.pickup_longitude},
        delivery={"address": order.delivery_address, "latitude": order.delivery_latitude, "longitude": order.delivery_longitude},
        pickup_slot_start=order.pickup_slot_start,
        pickup_slot_end=order.pickup_slot_end,
        delivery_slot_start=order.delivery_slot_start,
        delivery_slot_end=order.delivery_slot_end,
        notes=order.notes,
        reject_reason=order.reject_reason,
        cancel_reason=order.cancel_reason,
        payment=PaymentOut(
            id=payment.id,
            method=payment.payment_method,
            status=payment.payment_status,
            amount=payment.amount,
            paid_at=payment.paid_at,
        ) if payment else None,
        can_review=review_service.can_review(db, order),
        created_at=order.created_at,
        updated_at=order.updated_at,
    )


def history_out(db: Session, order: Order) -> list[StatusHistoryOut]:
    user_ids = {h.changed_by for h in order.history if h.changed_by is not None}
    names = dict(db.execute(select(User.id, User.name).where(User.id.in_(user_ids))).all()) if user_ids else {}
    return [
        StatusHistoryOut(
            from_status=h.from_status,
            to_status=h.to_status,
            changed_by=names.get(h.changed_by),
            note=h.note,
            created_at=h.created_at,
        )
        for h in order.history
    ]
