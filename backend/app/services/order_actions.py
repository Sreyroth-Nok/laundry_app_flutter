"""Everything that happens to an order after booking (PRD 4.6-4.8, 5.3-5.4, 6).

Every action follows the same pattern:
    1. lock the order row (two people acting at once can't both win)
    2. check it belongs to the caller (otherwise 404)
    3. change the status ONLY through order_workflow.change_status()
    4. notify the other side
    5. commit once, so all of it is saved or none of it is
"""

from datetime import datetime, timedelta
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.core.timeutil import from_db, now_local, to_db
from app.db.base import utc_now
from app.models import Order, Payment, Shop, ShopMember, User
from app.models.enums import OrderStatus as S
from app.models.enums import PaymentStatus
from app.schemas.order import OrderStatusUpdate
from app.services import order_workflow, pricing, settings_service
from app.services.notification_service import notify

# Statuses a shop sets by hand with PATCH /orders/{id}/status.
# The others have their own endpoint (cancel, weight, price approval) or are set by the system.
SHOP_MANUAL_STATUSES = {S.CONFIRMED, S.REJECTED, S.PICKED_UP, S.READY_FOR_DELIVERY, S.OUT_FOR_DELIVERY, S.DELIVERED}


# ---------- helpers ----------

def _lock(db: Session, order_id: int, *, shop_id: int | None = None, customer_id: int | None = None) -> Order:
    stmt = select(Order).where(Order.id == order_id).with_for_update()
    if shop_id is not None:
        stmt = stmt.where(Order.shop_id == shop_id)
    if customer_id is not None:
        stmt = stmt.where(Order.customer_id == customer_id)
    order = db.scalar(stmt)
    if order is None:
        raise AppError(404, "ORDER_NOT_FOUND", "Order not found.")
    return order


def _payment(db: Session, order: Order) -> Payment:
    return db.scalar(select(Payment).where(Payment.order_id == order.id).with_for_update())


def _to_customer(db: Session, order: Order, type_: str, title: str, message: str) -> None:
    notify(db, order.customer_id, type_, title, f"{order.order_number}: {message}", order_id=order.id)


def _to_shop(db: Session, order: Order, type_: str, title: str, message: str) -> None:
    for user_id in db.scalars(select(ShopMember.user_id).where(ShopMember.shop_id == order.shop_id)):
        notify(db, user_id, type_, title, f"{order.order_number}: {message}", order_id=order.id, shop_id=order.shop_id)


def _cancel(db: Session, order: Order, actor: order_workflow.Actor, user: User, reason: str, *, charge: Decimal) -> None:
    """Cancel the order. `charge` is what the customer still owes (0, or the delivery fee)."""
    order_workflow.change_status(db, order, S.CANCELLED, actor, user_id=user.id, note=reason)
    order.cancel_reason = reason
    order.cancelled_by = user.id
    payment = _payment(db, order)
    if payment is not None:
        payment.amount = charge
        if charge == 0:
            payment.payment_status = PaymentStatus.CANCELLED


def _slot_text(start: datetime, end: datetime) -> str:
    start, end = from_db(start), from_db(end)
    return f"{start:%a %d %b}, {start:%H:%M}-{end:%H:%M}"


def _money(value: Decimal) -> str:
    return f"${value:.2f}"


# ---------- Customer: cancel (PRD 5.4) ----------

def cancel_pending(db: Session, customer: User, order_id: int, reason: str) -> Order:
    """FR-37: a PENDING order is cancelled straight away."""
    order = _lock(db, order_id, customer_id=customer.id)
    if order.status != S.PENDING:
        raise AppError(
            409, "INVALID_TRANSITION",
            "Only a pending order can be cancelled directly. A confirmed order needs a cancellation request.",
        )
    _cancel(db, order, "customer", customer, reason.strip(), charge=Decimal("0"))
    _to_shop(db, order, "ORDER_CANCELLED", "Order cancelled", f"The customer cancelled. Reason: {reason}")
    db.commit()
    return order


def request_cancellation(db: Session, customer: User, order_id: int, reason: str) -> Order:
    """FR-38: a CONFIRMED order needs the shop's approval to cancel."""
    order = _lock(db, order_id, customer_id=customer.id)
    order_workflow.change_status(db, order, S.CANCELLATION_REQUESTED, "customer", user_id=customer.id, note=reason)
    order.cancel_reason = reason.strip()
    _to_shop(db, order, "CANCELLATION_REQUESTED", "Cancellation requested", f"Reason: {reason}. Approve or decline.")
    db.commit()
    return order


def decide_cancellation(db: Session, shop: Shop, user: User, order_id: int, approve: bool, note: str | None) -> Order:
    order = _lock(db, order_id, shop_id=shop.id)
    if order.status != S.CANCELLATION_REQUESTED:
        raise AppError(409, "INVALID_TRANSITION", "There is no cancellation request on this order.")
    if approve:
        _cancel(db, order, "shop", user, order.cancel_reason or "Cancelled at customer's request", charge=Decimal("0"))
        _to_customer(db, order, "CANCELLATION_APPROVED", "Order cancelled", "The shop approved your cancellation.")
    else:
        order_workflow.change_status(db, order, S.CONFIRMED, "shop", user_id=user.id, note=note)
        order.cancel_reason = None
        msg = "The shop could not cancel this order; pickup goes ahead." + (f" Note: {note}" if note else "")
        _to_customer(db, order, "CANCELLATION_DECLINED", "Cancellation declined", msg)
    db.commit()
    return order


# ---------- Shop: weight and final price (PRD 5.2, 5.3) ----------

def needs_price_approval(db: Session, estimated_total: Decimal, final_total: Decimal) -> bool:
    """More than X% (default 20%) above the estimate -> the customer must approve."""
    pct = settings_service.get_decimal(db, settings_service.PRICE_APPROVAL_THRESHOLD_PCT)
    return final_total > estimated_total * (1 + pct / 100)


def record_weight(db: Session, shop: Shop, user: User, order_id: int, actual_weight: Decimal) -> Order:
    """FR-32/33. Allowed after pickup, and again to correct a mistake while waiting for approval."""
    order = _lock(db, order_id, shop_id=shop.id)
    if order.status not in (S.PICKED_UP, S.PRICE_APPROVAL_PENDING):
        raise AppError(409, "WEIGHT_NOT_ALLOWED", "Weight can only be recorded after pickup and before processing.")

    weight = pricing.round_weight(actual_weight)
    final = pricing.calculate(weight, order.price_per_kg, order.min_weight_kg, order.delivery_fee)
    order.actual_weight = weight
    order.final_total = final.total
    _payment(db, order).amount = final.total

    note = f"Weighed {weight} kg. Final {_money(final.total)} (estimate {_money(order.estimated_total)})."
    if needs_price_approval(db, order.estimated_total, final.total):
        if order.status == S.PICKED_UP:
            order_workflow.change_status(db, order, S.PRICE_APPROVAL_PENDING, "system", user_id=None, note=note)
        _to_customer(
            db, order, "PRICE_APPROVAL_NEEDED", "Please approve the final price",
            f"Your laundry weighs {weight} kg, so the price is {_money(final.total)} instead of "
            f"{_money(order.estimated_total)}. Approve to continue, or decline and it will be returned unwashed "
            f"(delivery fee {_money(order.delivery_fee)}).",
        )
    else:
        order_workflow.change_status(db, order, S.PROCESSING, "system", user_id=None, note=note)
        _to_customer(
            db, order, "PROCESSING_STARTED", "Washing started",
            f"Weighed {weight} kg. Final price {_money(final.total)}.",
        )
    db.commit()
    return order


def decide_price(db: Session, order_id: int, approve: bool, actor: order_workflow.Actor, user: User,
                 *, shop: Shop | None = None, note: str | None = None) -> Order:
    """The customer approves or declines, or the shop records what the customer said by phone."""
    order = _lock(db, order_id, shop_id=shop.id if shop else None, customer_id=user.id if actor == "customer" else None)
    if order.status != S.PRICE_APPROVAL_PENDING:
        raise AppError(409, "INVALID_TRANSITION", "This order is not waiting for price approval.")

    who = "Customer" if actor == "customer" else f"Shop (for customer){': ' + note if note else ''}"
    if approve:
        order_workflow.change_status(db, order, S.PROCESSING, actor, user_id=user.id, note=f"{who} approved {_money(order.final_total)}")
        if actor == "customer":
            _to_shop(db, order, "PRICE_APPROVED", "Price approved", f"The customer approved {_money(order.final_total)}. Start washing.")
        else:
            _to_customer(db, order, "PROCESSING_STARTED", "Washing started", f"Final price {_money(order.final_total)}.")
    else:
        reason = f"{who} declined the final price of {_money(order.final_total)}"
        # PRD 5.3: returned unwashed; the customer pays only the delivery fee.
        _cancel(db, order, actor, user, reason, charge=order.delivery_fee)
        if actor == "customer":
            _to_shop(db, order, "PRICE_DECLINED", "Price declined",
                     f"Return the laundry unwashed and collect the delivery fee {_money(order.delivery_fee)}.")
        else:
            _to_customer(db, order, "ORDER_CANCELLED", "Order cancelled",
                         f"Your laundry will be returned unwashed. Delivery fee {_money(order.delivery_fee)}.")
    db.commit()
    return order


# ---------- Shop: delivery slot and manual statuses ----------

def set_delivery_slot(db: Session, shop: Shop, user: User, order_id: int, start: datetime, end: datetime) -> Order:
    """FR-35. Set (or move) the delivery window while processing or ready."""
    order = _lock(db, order_id, shop_id=shop.id)
    if order.status not in (S.PROCESSING, S.READY_FOR_DELIVERY):
        raise AppError(409, "DELIVERY_SLOT_NOT_ALLOWED", "The delivery slot is set while the laundry is processed or ready.")
    now = now_local()
    if end <= now:
        raise AppError(422, "INVALID_DELIVERY_SLOT", "The delivery slot must be in the future.")
    if start > now + timedelta(days=14):
        raise AppError(422, "INVALID_DELIVERY_SLOT", "The delivery slot must be within 14 days.")

    order.delivery_slot_start, order.delivery_slot_end = to_db(start), to_db(end)
    if order.status == S.READY_FOR_DELIVERY:  # moved after the customer was told
        _to_customer(db, order, "DELIVERY_SLOT_CHANGED", "Delivery time changed",
                     f"New delivery time: {_slot_text(order.delivery_slot_start, order.delivery_slot_end)}.")
    db.commit()
    return order


def update_status(db: Session, shop: Shop, user: User, order_id: int, data: OrderStatusUpdate) -> Order:
    order = _lock(db, order_id, shop_id=shop.id)
    new = data.status
    if new not in SHOP_MANUAL_STATUSES:
        raise AppError(409, "INVALID_TRANSITION", f"{new} is not set here (it has its own action or is automatic).")

    reason = data.reason.strip() if data.reason else None
    if new == S.REJECTED and not reason:
        raise AppError(422, "REASON_REQUIRED", "A reason is required to reject an order.")
    if new == S.READY_FOR_DELIVERY and order.delivery_slot_start is None:
        raise AppError(409, "DELIVERY_SLOT_REQUIRED", "Set the delivery slot first.")

    order_workflow.change_status(db, order, new, "shop", user_id=user.id, note=reason or data.note)

    if new == S.CONFIRMED:
        _to_customer(db, order, "ORDER_CONFIRMED", "Order confirmed",
                     f"{shop.name} confirmed. Pickup {_slot_text(order.pickup_slot_start, order.pickup_slot_end)}.")
    elif new == S.REJECTED:
        order.reject_reason = reason
        _payment(db, order).payment_status = PaymentStatus.CANCELLED
        _to_customer(db, order, "ORDER_REJECTED", "Order rejected", f"{shop.name} could not take it. Reason: {reason}")
    elif new == S.PICKED_UP:
        _to_customer(db, order, "PICKED_UP", "Laundry picked up", "The shop will weigh it and confirm the final price.")
    elif new == S.READY_FOR_DELIVERY:
        _to_customer(db, order, "READY_FOR_DELIVERY", "Laundry ready",
                     f"Delivery {_slot_text(order.delivery_slot_start, order.delivery_slot_end)}.")
    elif new == S.OUT_FOR_DELIVERY:
        _to_customer(db, order, "OUT_FOR_DELIVERY", "Out for delivery",
                     f"On its way. Please have {_money(order.final_total)} ready (cash).")
    elif new == S.DELIVERED:
        _to_customer(db, order, "DELIVERED", "Laundry delivered", "Thank you for using WashMate.")
        _complete_if_paid(db, order)
    db.commit()
    return order


# ---------- Shop: payment (PRD 4.8) ----------

def mark_paid(db: Session, shop: Shop, user: User, payment_id: int) -> Order:
    """FR-43: COD cash collected. Allowed on delivery, or for the delivery fee of a declined order."""
    payment = db.get(Payment, payment_id)
    if payment is None:
        raise AppError(404, "PAYMENT_NOT_FOUND", "Payment not found.")
    order = _lock(db, payment.order_id, shop_id=shop.id)  # 404 if it's another shop's payment
    payment = _payment(db, order)

    if payment.payment_status != PaymentStatus.PENDING:
        raise AppError(409, "PAYMENT_ALREADY_SETTLED", f"This payment is already {payment.payment_status}.")
    due = order.status in (S.OUT_FOR_DELIVERY, S.DELIVERED) or (order.status == S.CANCELLED and payment.amount > 0)
    if not due:
        raise AppError(409, "PAYMENT_NOT_DUE", "Cash is collected at delivery.")

    payment.payment_status = PaymentStatus.PAID
    payment.paid_at = utc_now()
    payment.recorded_by = user.id
    _complete_if_paid(db, order, payment)
    db.commit()
    return order


def _complete_if_paid(db: Session, order: Order, payment: Payment | None = None) -> None:
    """DELIVERED + PAID -> COMPLETED, whichever happens second."""
    payment = payment or _payment(db, order)
    if order.status == S.DELIVERED and payment.payment_status == PaymentStatus.PAID:
        order_workflow.change_status(db, order, S.COMPLETED, "system", user_id=None)
        _to_customer(db, order, "ORDER_COMPLETED", "Order completed", "Paid and delivered. You can now rate the shop.")
