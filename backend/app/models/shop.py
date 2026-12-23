from datetime import datetime, time
from decimal import Decimal

from sqlalchemy import (
    BigInteger,
    Boolean,
    DateTime,
    ForeignKey,
    Integer,
    Numeric,
    SmallInteger,
    String,
    Text,
    Time,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.timeutil import now_local
from app.db.base import Base, IdMixin, TimestampMixin, utc_now
from app.models.enums import MemberRole, ShopStatus


class Shop(IdMixin, TimestampMixin, Base):
    __tablename__ = "shops"

    # Unique: one shop per owner in the MVP (PRD 5.1).
    owner_id: Mapped[int] = mapped_column(BigInteger, ForeignKey("users.id"), unique=True)
    name: Mapped[str] = mapped_column(String(150))
    description: Mapped[str | None] = mapped_column(Text)
    phone: Mapped[str] = mapped_column(String(20))
    email: Mapped[str | None] = mapped_column(String(150))
    address: Mapped[str] = mapped_column(Text)
    latitude: Mapped[Decimal] = mapped_column(Numeric(10, 7))
    longitude: Mapped[Decimal] = mapped_column(Numeric(10, 7))
    image_url: Mapped[str | None] = mapped_column(String(500))
    document_url: Mapped[str | None] = mapped_column(String(500))
    service_radius_km: Mapped[Decimal] = mapped_column(Numeric(5, 2), default=Decimal("5.00"))
    delivery_fee: Mapped[Decimal] = mapped_column(Numeric(10, 2), default=Decimal("0.00"))
    min_weight_kg: Mapped[Decimal] = mapped_column(Numeric(8, 2), default=Decimal("0.00"))
    avg_rating: Mapped[Decimal] = mapped_column(Numeric(3, 2), default=Decimal("0.00"))
    review_count: Mapped[int] = mapped_column(Integer, default=0)
    status: Mapped[str] = mapped_column(String(30), default=ShopStatus.PENDING, index=True)
    status_reason: Mapped[str | None] = mapped_column(Text)

    owner: Mapped["User"] = relationship(foreign_keys=[owner_id])  # noqa: F821
    members: Mapped[list["ShopMember"]] = relationship(back_populates="shop")
    opening_hours: Mapped[list["ShopOpeningHours"]] = relationship(
        back_populates="shop",
        order_by="ShopOpeningHours.day_of_week",
        cascade="all, delete-orphan",
    )
    services: Mapped[list["Service"]] = relationship(  # noqa: F821
        order_by="Service.id", viewonly=True
    )

    @property
    def has_document(self) -> bool:
        return bool(self.document_url)

    @property
    def is_open_now(self) -> bool:
        return is_open_at(self.opening_hours, now_local())


def is_open_at(hours: list["ShopOpeningHours"], moment: datetime) -> bool:
    """moment must be Cambodia local time."""
    for day in hours:
        if day.day_of_week == moment.weekday():
            if day.is_closed or day.open_time is None or day.close_time is None:
                return False
            return day.open_time <= moment.time() < day.close_time
    return False  # no opening hours set for today


class ShopMember(IdMixin, Base):
    """Links owners and staff to a shop. Data isolation is checked through this table (PRD 3.5)."""

    __tablename__ = "shop_members"
    __table_args__ = (UniqueConstraint("shop_id", "user_id"),)

    shop_id: Mapped[int] = mapped_column(BigInteger, ForeignKey("shops.id", ondelete="CASCADE"))
    user_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    member_role: Mapped[str] = mapped_column(String(30), default=MemberRole.STAFF)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now)

    shop: Mapped[Shop] = relationship(back_populates="members")


class ShopOpeningHours(IdMixin, Base):
    __tablename__ = "shop_opening_hours"
    __table_args__ = (UniqueConstraint("shop_id", "day_of_week"),)

    shop_id: Mapped[int] = mapped_column(BigInteger, ForeignKey("shops.id", ondelete="CASCADE"))
    day_of_week: Mapped[int] = mapped_column(SmallInteger)  # 0 = Monday ... 6 = Sunday
    open_time: Mapped[time | None] = mapped_column(Time)
    close_time: Mapped[time | None] = mapped_column(Time)
    is_closed: Mapped[bool] = mapped_column(Boolean, default=False)

    shop: Mapped[Shop] = relationship(back_populates="opening_hours")
