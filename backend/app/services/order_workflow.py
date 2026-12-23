"""The order state machine: PRD Section 6.2 as data.

Every status change in the whole app goes through change_status(), so a move
that is not in TRANSITIONS (e.g. PENDING -> DELIVERED) is impossible,
whoever asks for it (PRD test case 15).
"""

from typing import Literal

from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.models import Order, OrderStatusHistory
from app.models.enums import OrderStatus as S

Actor = Literal["customer", "shop", "system"]

# (from, to) -> who may make that move
TRANSITIONS: dict[tuple[S, S], set[Actor]] = {
    (S.PENDING, S.CONFIRMED): {"shop"},
    (S.PENDING, S.REJECTED): {"shop"},
    (S.PENDING, S.CANCELLED): {"customer"},
    (S.CONFIRMED, S.CANCELLATION_REQUESTED): {"customer"},
    (S.CANCELLATION_REQUESTED, S.CANCELLED): {"shop"},
    (S.CANCELLATION_REQUESTED, S.CONFIRMED): {"shop"},
    (S.CONFIRMED, S.PICKED_UP): {"shop"},
    (S.PICKED_UP, S.PROCESSING): {"system"},
    (S.PICKED_UP, S.PRICE_APPROVAL_PENDING): {"system"},
    # customer approves / shop records the customer's approval / system: corrected weight is now within the limit
    (S.PRICE_APPROVAL_PENDING, S.PROCESSING): {"customer", "shop", "system"},
    (S.PRICE_APPROVAL_PENDING, S.CANCELLED): {"customer", "shop"},
    (S.PROCESSING, S.READY_FOR_DELIVERY): {"shop"},
    (S.READY_FOR_DELIVERY, S.OUT_FOR_DELIVERY): {"shop"},
    (S.OUT_FOR_DELIVERY, S.DELIVERED): {"shop"},
    (S.DELIVERED, S.COMPLETED): {"system"},
}

FINAL_STATUSES = {S.REJECTED, S.CANCELLED, S.COMPLETED}


def can_change(current: str, new: str, actor: Actor) -> bool:
    return actor in TRANSITIONS.get((S(current), S(new)), set())


def change_status(
    db: Session,
    order: Order,
    new: S,
    actor: Actor,
    *,
    user_id: int | None,
    note: str | None = None,
) -> None:
    """Check the move, update the order and write the history row. Does not commit."""
    if not can_change(order.status, new, actor):
        raise AppError(
            409,
            "INVALID_TRANSITION",
            f"Order cannot move from {order.status} to {new}.",
        )
    db.add(
        OrderStatusHistory(
            order_id=order.id,
            from_status=order.status,
            to_status=new,
            changed_by=user_id,
            note=note,
        )
    )
    order.status = new
