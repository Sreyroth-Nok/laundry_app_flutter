"""/api/payments: COD payment status (PRD 4.8)."""

from fastapi import APIRouter

from app.api.deps import DbSession, ShopCtx
from app.schemas.order import OrderOut, PaymentStatusIn
from app.services import order_actions, order_service

router = APIRouter(prefix="/payments", tags=["payments"])


@router.patch("/{payment_id}/status", response_model=OrderOut)
def mark_paid(payment_id: int, data: PaymentStatusIn, ctx: ShopCtx, db: DbSession) -> OrderOut:
    """FR-43: the shop marks the cash as collected. A DELIVERED order then becomes COMPLETED.
    Returns the whole order so the dashboard sees both changes."""
    order = order_actions.mark_paid(db, ctx.shop, ctx.user, payment_id)
    return order_service.to_out(db, order)
