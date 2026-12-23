"""Shop staff accounts, managed by the owner (PRD 3.2, 3.3)."""

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.core.security import hash_password
from app.models import Shop, ShopMember, User
from app.models.enums import MemberRole, UserRole, UserStatus
from app.schemas.staff import StaffCreate, StaffOut
from app.services.auth_service import create_user, revoke_all_for_user


def _to_out(member: ShopMember, user: User) -> StaffOut:
    return StaffOut(
        user_id=user.id,
        name=user.name,
        phone=user.phone,
        email=user.email,
        status=user.status,
        added_at=member.created_at,
    )


def list_staff(db: Session, shop: Shop) -> list[StaffOut]:
    rows = db.execute(
        select(ShopMember, User)
        .join(User, User.id == ShopMember.user_id)
        .where(ShopMember.shop_id == shop.id, ShopMember.member_role == MemberRole.STAFF)
        .order_by(ShopMember.id)
    ).all()
    return [_to_out(m, u) for m, u in rows]


def add_staff(db: Session, shop: Shop, data: StaffCreate) -> StaffOut:
    existing = db.scalar(select(User).where(User.phone == data.phone))
    if existing is not None:
        # A staff member who was removed earlier can be added again (to any shop).
        is_free_staff = existing.role == UserRole.SHOP_STAFF and db.scalar(
            select(ShopMember.id).where(ShopMember.user_id == existing.id)
        ) is None
        if not is_free_staff:
            raise AppError(409, "PHONE_TAKEN", "This phone number is already registered.")
        existing.name = data.name
        existing.password_hash = hash_password(data.password)
        existing.status = UserStatus.ACTIVE
        user = existing
    else:
        user = create_user(
            db,
            name=data.name,
            phone=data.phone,
            email=data.email,
            password=data.password,
            role=UserRole.SHOP_STAFF,
        )

    member = ShopMember(shop_id=shop.id, user_id=user.id, member_role=MemberRole.STAFF)
    db.add(member)
    db.commit()
    return _to_out(member, user)


def remove_staff(db: Session, shop: Shop, user_id: int) -> None:
    """Unlink the staff member and end their sessions. The user row is kept,
    because order history points to it (changed_by)."""
    member = db.scalar(
        select(ShopMember).where(
            ShopMember.shop_id == shop.id,
            ShopMember.user_id == user_id,
            ShopMember.member_role == MemberRole.STAFF,
        )
    )
    if member is None:
        raise AppError(404, "STAFF_NOT_FOUND", "Staff member not found.")
    db.delete(member)
    revoke_all_for_user(db, user_id)
    db.commit()
