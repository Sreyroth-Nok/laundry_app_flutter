"""/api/orders: booking (customer) and order status (shop)."""

from typing import Annotated

from fastapi import APIRouter, Depends, Header, Response, status

from app.api.deps import CurrentUser, DbSession, Pagination, ShopCtx, get_shop_context, require_roles
from app.core.errors import AppError
from app.models import User
from app.models.enums import OrderStatus, UserRole
from app.schemas.common import Page
from app.schemas.order import (
    DecisionIn,
    DeliverySlotIn,
    OrderCreate,
    OrderOut,
    OrderStatusUpdate,
    OrderSummaryOut,
    QuoteOut,
    PaymentOut,
    QuoteRequest,
    ReasonIn,
    StatusHistoryOut,
    WeightIn,
)
from app.schemas.review import ReviewIn, ReviewOut
from app.services import order_actions, order_service, review_service

router = APIRouter(prefix="/orders", tags=["orders"])

Customer = Annotated[User, Depends(require_roles(UserRole.CUSTOMER))]


@router.post("/quote", response_model=QuoteOut)
def get_quote(data: QuoteRequest, db: DbSession) -> QuoteOut:
    """FR-25: the estimated price breakdown to show before the customer confirms."""
    service, estimate = order_service.quote(db, data.service_id, data.estimated_weight)
    return QuoteOut(
        shop_id=service.shop_id,
        service_id=service.id,
        service_name=service.name,
        estimate=order_service.breakdown_out(estimate),
    )


@router.post("", status_code=status.HTTP_201_CREATED, response_model=OrderOut)
def create_order(
    data: OrderCreate,
    user: Customer,
    db: DbSession,
    response: Response,
    idempotency_key: Annotated[
        str,
        Header(
            alias="Idempotency-Key",
            min_length=8,
            max_length=64,
            description="A new random value (e.g. a UUID) per booking. Resend the SAME value when retrying.",
        ),
    ],
) -> OrderOut:
    """201 = order created. 200 = this key was already used for the same order: that order is returned."""
    order, created = order_service.create_order(db, user, data, idempotency_key)
    if not created:
        response.status_code = status.HTTP_200_OK
    return order_service.to_out(db, order)


@router.get("", response_model=Page[OrderSummaryOut])
def list_my_orders(
    user: Customer, db: DbSession, paging: Pagination, status: OrderStatus | None = None
) -> Page[OrderSummaryOut]:
    """FR-26 / order history: the customer's own orders, newest first."""
    items, total = order_service.list_customer_orders(
        db, user, status=status, offset=paging.offset, limit=paging.page_size
    )
    return Page(items=items, total=total, page=paging.page, page_size=paging.page_size)


@router.get("/{order_id}", response_model=OrderOut)
def get_order(order_id: int, user: CurrentUser, db: DbSession) -> OrderOut:
    return order_service.to_out(db, order_service.get_order_for_user(db, user, order_id))


@router.get("/{order_id}/history", response_model=list[StatusHistoryOut])
def get_history(order_id: int, user: CurrentUser, db: DbSession) -> list[StatusHistoryOut]:
    """The timeline (PRD Section 6)."""
    return order_service.history_out(db, order_service.get_order_for_user(db, user, order_id))


# ---------- Customer actions ----------

@router.post("/{order_id}/cancel", response_model=OrderOut)
def cancel(order_id: int, data: ReasonIn, user: Customer, db: DbSession) -> OrderOut:
    """FR-37: cancel a PENDING order."""
    return order_service.to_out(db, order_actions.cancel_pending(db, user, order_id, data.reason))


@router.post("/{order_id}/cancellation-request", response_model=OrderOut)
def request_cancellation(order_id: int, data: ReasonIn, user: Customer, db: DbSession) -> OrderOut:
    """FR-38: ask the shop to cancel a CONFIRMED order."""
    return order_service.to_out(db, order_actions.request_cancellation(db, user, order_id, data.reason))


@router.post("/{order_id}/price-approval", response_model=OrderOut)
def price_approval(order_id: int, data: DecisionIn, user: CurrentUser, db: DbSession) -> OrderOut:
    """PRD 5.3. The customer answers; or a shop user records the customer's answer (e.g. by phone)."""
    if user.role == UserRole.CUSTOMER:
        order = order_actions.decide_price(db, order_id, data.approve, "customer", user)
    elif user.role in (UserRole.SHOP_OWNER, UserRole.SHOP_STAFF):
        ctx = get_shop_context(db, user)  # the caller's own shop, as in every shop route
        order = order_actions.decide_price(db, order_id, data.approve, "shop", user, shop=ctx.shop, note=data.note)
    else:
        raise AppError(403, "FORBIDDEN", "You do not have permission to do this.")
    return order_service.to_out(db, order)


# ---------- Shop actions (owner and staff) ----------

@router.patch("/{order_id}/status", response_model=OrderOut)
def update_status(order_id: int, data: OrderStatusUpdate, ctx: ShopCtx, db: DbSession) -> OrderOut:
    """CONFIRMED / REJECTED (reason) / PICKED_UP / READY_FOR_DELIVERY (slot needed) / OUT_FOR_DELIVERY / DELIVERED.
    PROCESSING and COMPLETED are set automatically; cancelling has its own endpoints."""
    return order_service.to_out(db, order_actions.update_status(db, ctx.shop, ctx.user, order_id, data))


@router.post("/{order_id}/cancellation-request/decision", response_model=OrderOut)
def decide_cancellation(order_id: int, data: DecisionIn, ctx: ShopCtx, db: DbSession) -> OrderOut:
    order = order_actions.decide_cancellation(db, ctx.shop, ctx.user, order_id, data.approve, data.note)
    return order_service.to_out(db, order)


@router.patch("/{order_id}/weight", response_model=OrderOut)
def record_weight(order_id: int, data: WeightIn, ctx: ShopCtx, db: DbSession) -> OrderOut:
    """FR-32/33: record the actual weight; the final price and the approval rule follow."""
    order = order_actions.record_weight(db, ctx.shop, ctx.user, order_id, data.actual_weight)
    return order_service.to_out(db, order)


@router.patch("/{order_id}/delivery-slot", response_model=OrderOut)
def set_delivery_slot(order_id: int, data: DeliverySlotIn, ctx: ShopCtx, db: DbSession) -> OrderOut:
    order = order_actions.set_delivery_slot(db, ctx.shop, ctx.user, order_id, data.start, data.end)
    return order_service.to_out(db, order)


# ---------- Payment ----------

@router.get("/{order_id}/payment", response_model=PaymentOut)
def get_payment(order_id: int, user: CurrentUser, db: DbSession) -> PaymentOut:
    """FR-44: same access as the order itself."""
    order = order_service.get_order_for_user(db, user, order_id)
    return order_service.to_out(db, order).payment


# ---------- Review ----------

@router.post("/{order_id}/review", status_code=status.HTTP_201_CREATED, response_model=ReviewOut)
def review_order(order_id: int, data: ReviewIn, user: Customer, db: DbSession) -> ReviewOut:
    """FR-49: once per COMPLETED order, within 30 days of completion."""
    review = review_service.create_review(db, user, order_id, data)
    return ReviewOut(
        id=review.id, rating=review.rating, comment=review.comment,
        customer_name=review_service.short_name(user.name), created_at=review.created_at,
    )
