from datetime import datetime
from decimal import Decimal

from sqlalchemy import BigInteger, DateTime, ForeignKey, Numeric, String
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, IdMixin, TimestampMixin
from app.models.enums import PaymentMethod, PaymentStatus


class Payment(IdMixin, TimestampMixin, Base):
    __tablename__ = "payments"

    # Unique: one payment per order in the MVP.
    order_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("orders.id", ondelete="CASCADE"), unique=True
    )
    amount: Mapped[Decimal] = mapped_column(Numeric(10, 2))
    payment_method: Mapped[str] = mapped_column(String(30), default=PaymentMethod.COD)
    payment_status: Mapped[str] = mapped_column(String(30), default=PaymentStatus.PENDING)
    paid_at: Mapped[datetime | None] = mapped_column(DateTime)
    recorded_by: Mapped[int | None] = mapped_column(BigInteger, ForeignKey("users.id"))
