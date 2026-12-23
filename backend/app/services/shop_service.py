"""Shop registration, profile, opening hours and approval (PRD 4.2, 5.5)."""

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.models import Service, Shop, ShopMember, ShopOpeningHours, User
from app.models.enums import MemberRole, ShopStatus, UserRole
from app.schemas.shop import OpeningHoursUpdate, ShopRegisterRequest, ShopUpdate
from app.services.auth_service import create_user
from app.services.notification_service import notify


def register_shop(db: Session, data: ShopRegisterRequest) -> tuple[User, Shop]:
    """One transaction: owner account + shop (PENDING) + owner membership."""
    owner = create_user(
        db,
        name=data.owner.name,
        phone=data.owner.phone,
        email=data.owner.email,
        password=data.owner.password,
        role=UserRole.SHOP_OWNER,
    )
    shop = Shop(
        owner_id=owner.id,
        name=data.shop.name,
        description=data.shop.description,
        phone=data.shop.phone or owner.phone,
        email=data.shop.email,
        address=data.shop.address,
        latitude=data.shop.latitude,
        longitude=data.shop.longitude,
        status=ShopStatus.PENDING,
    )
    db.add(shop)
    db.flush()  # gives shop.id
    db.add(ShopMember(shop_id=shop.id, user_id=owner.id, member_role=MemberRole.OWNER))
    db.commit()
    return owner, shop


def update_shop(db: Session, shop: Shop, data: ShopUpdate) -> Shop:
    for field, value in data.model_dump().items():
        setattr(shop, field, value)
    db.commit()
    return shop


def set_opening_hours(db: Session, shop: Shop, data: OpeningHoursUpdate) -> Shop:
    """Update rows in place (one per weekday) instead of delete + insert,
    which would clash with the unique (shop_id, day_of_week) key."""
    existing = {row.day_of_week: row for row in shop.opening_hours}
    for day in data.days:
        row = existing.get(day.day_of_week)
        if row is None:
            row = ShopOpeningHours(day_of_week=day.day_of_week)
            shop.opening_hours.append(row)
        row.is_closed = day.is_closed
        row.open_time = day.open_time
        row.close_time = day.close_time
    db.commit()
    db.refresh(shop)
    return shop


def resubmit(db: Session, shop: Shop) -> Shop:
    """FR-10: a rejected shop fixes its details and asks for review again."""
    if shop.status != ShopStatus.REJECTED:
        raise AppError(409, "INVALID_SHOP_STATUS_CHANGE", "Only a rejected shop can be resubmitted.")
    shop.status = ShopStatus.PENDING
    shop.status_reason = None
    db.commit()
    return shop


# ---------- Super Admin ----------

# action -> (allowed current statuses, new status, reason required, notification)
_ADMIN_ACTIONS = {
    "approve": ({ShopStatus.PENDING}, ShopStatus.APPROVED, False,
                ("SHOP_APPROVED", "Shop approved", "Your shop is approved. Add an active service to appear to customers.")),
    "reject": ({ShopStatus.PENDING}, ShopStatus.REJECTED, True,
               ("SHOP_REJECTED", "Shop not approved", "Your shop was not approved. Reason: {reason}")),
    "suspend": ({ShopStatus.APPROVED}, ShopStatus.SUSPENDED, True,
                ("SHOP_SUSPENDED", "Shop suspended", "Your shop was suspended and cannot take new orders. Reason: {reason}")),
    "reactivate": ({ShopStatus.SUSPENDED}, ShopStatus.APPROVED, False,
                   ("SHOP_REACTIVATED", "Shop reactivated", "Your shop is active again.")),
}


def change_status_by_admin(db: Session, shop: Shop, action: str, reason: str | None) -> Shop:
    allowed_from, new_status, needs_reason, (n_type, n_title, n_message) = _ADMIN_ACTIONS[action]
    reason = reason.strip() if reason else None

    if shop.status not in allowed_from:
        raise AppError(
            409,
            "INVALID_SHOP_STATUS_CHANGE",
            f"Cannot {action} a shop that is {shop.status}.",
        )
    if needs_reason and not reason:
        raise AppError(422, "REASON_REQUIRED", f"A reason is required to {action} a shop.")

    shop.status = new_status
    shop.status_reason = reason if needs_reason else None
    notify(db, shop.owner_id, n_type, n_title, n_message.format(reason=reason), shop_id=shop.id)
    db.commit()
    return shop


def get_shop_or_404(db: Session, shop_id: int) -> Shop:
    shop = db.get(Shop, shop_id)
    if shop is None:
        raise AppError(404, "SHOP_NOT_FOUND", "Shop not found.")
    return shop


def active_service_count(db: Session, shop_id: int) -> int:
    return db.scalar(
        select(func.count()).select_from(Service).where(
            Service.shop_id == shop_id, Service.is_active.is_(True)
        )
    ) or 0
