from datetime import datetime
from decimal import Decimal

from sqlalchemy import (
    BigInteger,
    DateTime,
    ForeignKey,
    Index,
    Numeric,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, CreatedAtMixin, IdMixin, TimestampMixin
from app.models.enums import OrderStatus


class Order(IdMixin, TimestampMixin, Base):
    __tablename__ = "orders"
    __table_args__ = (
        UniqueConstraint("customer_id", "idempotency_key"),  # FR-28: no duplicate orders
        Index("ix_orders_shop_status", "shop_id", "status"),
        Index("ix_orders_customer_created", "customer_id", "created_at"),
    )

    order_number: Mapped[str] = mapped_column(String(30), unique=True)
    idempotency_key: Mapped[str] = mapped_column(String(64))
    customer_id: Mapped[int] = mapped_column(BigInteger, ForeignKey("users.id"))
    shop_id: Mapped[int] = mapped_column(BigInteger, ForeignKey("shops.id"))
    service_id: Mapped[int] = mapped_column(BigInteger, ForeignKey("services.id"), index=True)

    # Copied at booking time (FR-27), so later edits never change this order.
    service_name: Mapped[str] = mapped_column(String(100))
    price_per_kg: Mapped[Decimal] = mapped_column(Numeric(10, 2))
    min_weight_kg: Mapped[Decimal] = mapped_column(Numeric(8, 2))
    delivery_fee: Mapped[Decimal] = mapped_column(Numeric(10, 2))
    pickup_address: Mapped[str] = mapped_column(Text)
    pickup_latitude: Mapped[Decimal] = mapped_column(Numeric(10, 7))
    pickup_longitude: Mapped[Decimal] = mapped_column(Numeric(10, 7))
    delivery_address: Mapped[str] = mapped_column(Text)
    delivery_latitude: Mapped[Decimal] = mapped_column(Numeric(10, 7))
    delivery_longitude: Mapped[Decimal] = mapped_column(Numeric(10, 7))

    estimated_weight: Mapped[Decimal] = mapped_column(Numeric(8, 2))
    actual_weight: Mapped[Decimal | None] = mapped_column(Numeric(8, 2))
    estimated_total: Mapped[Decimal] = mapped_column(Numeric(10, 2))
    final_total: Mapped[Decimal | None] = mapped_column(Numeric(10, 2))

    pickup_slot_start: Mapped[datetime] = mapped_column(DateTime)
    pickup_slot_end: Mapped[datetime] = mapped_column(DateTime)
    delivery_slot_start: Mapped[datetime | None] = mapped_column(DateTime)
    delivery_slot_end: Mapped[datetime | None] = mapped_column(DateTime)

    status: Mapped[str] = mapped_column(String(40), default=OrderStatus.PENDING)
    reject_reason: Mapped[str | None] = mapped_column(Text)
    cancel_reason: Mapped[str | None] = mapped_column(Text)
    cancelled_by: Mapped[int | None] = mapped_column(BigInteger, ForeignKey("users.id"))
    notes: Mapped[str | None] = mapped_column(Text)

    history: Mapped[list["OrderStatusHistory"]] = relationship(
        back_populates="order", order_by="OrderStatusHistory.id"
    )
    shop: Mapped["Shop"] = relationship()  # noqa: F821
    customer: Mapped["User"] = relationship(foreign_keys=[customer_id])  # noqa: F821


class OrderStatusHistory(IdMixin, CreatedAtMixin, Base):
    __tablename__ = "order_status_history"

    order_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("orders.id", ondelete="CASCADE"), index=True
    )
    from_status: Mapped[str | None] = mapped_column(String(40))
    to_status: Mapped[str] = mapped_column(String(40))
    # NULL when the system made the change (e.g. automatic COMPLETED).
    changed_by: Mapped[int | None] = mapped_column(BigInteger, ForeignKey("users.id"))
    note: Mapped[str | None] = mapped_column(Text)

    order: Mapped[Order] = relationship(back_populates="history")
