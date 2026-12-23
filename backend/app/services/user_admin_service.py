"""Super Admin: user accounts (PRD 3.4, 7.4)."""

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.core.phone import normalize_phone
from app.models import Shop, ShopMember, User
from app.models.enums import UserRole, UserStatus
from app.schemas.report import AdminUserOut
from app.services.auth_service import revoke_all_for_user


def _query():
    return (
        select(User, Shop.id, Shop.name)
        .outerjoin(ShopMember, ShopMember.user_id == User.id)
        .outerjoin(Shop, Shop.id == ShopMember.shop_id)
    )


def _out(user: User, shop_id: int | None, shop_name: str | None) -> AdminUserOut:
    return AdminUserOut(
        id=user.id, name=user.name, phone=user.phone, email=user.email, role=user.role,
        status=user.status, shop_id=shop_id, shop_name=shop_name, created_at=user.created_at,
    )


def list_users(db: Session, *, role: UserRole | None, status: UserStatus | None, q: str | None,
               offset: int, limit: int) -> tuple[list[AdminUserOut], int]:
    stmt = _query()
    if role is not None:
        stmt = stmt.where(User.role == role)
    if status is not None:
        stmt = stmt.where(User.status == status)
    if q:
        q = q.strip()
        conditions = [User.name.contains(q, autoescape=True), User.email.contains(q.lower(), autoescape=True)]
        try:
            conditions.append(User.phone == normalize_phone(q))  # "012 345 678" finds +85512345678
        except ValueError:
            pass
        stmt = stmt.where(or_(*conditions))

    total = db.scalar(select(func.count()).select_from(stmt.subquery())) or 0
    rows = db.execute(stmt.order_by(User.created_at.desc(), User.id.desc()).offset(offset).limit(limit)).all()
    return [_out(*row) for row in rows], total


def get_user(db: Session, user_id: int) -> AdminUserOut:
    row = db.execute(_query().where(User.id == user_id)).first()
    if row is None:
        raise AppError(404, "USER_NOT_FOUND", "User not found.")
    return _out(*row)


def change_status(db: Session, admin: User, user_id: int, action: str) -> AdminUserOut:
    user = db.get(User, user_id)
    if user is None:
        raise AppError(404, "USER_NOT_FOUND", "User not found.")
    if user.role == UserRole.SUPER_ADMIN:
        # Stops an admin locking themselves (or the only other admin) out.
        raise AppError(409, "CANNOT_CHANGE_ADMIN", "Super Admin accounts cannot be suspended here.")

    if action == "suspend":
        if user.status == UserStatus.SUSPENDED:
            raise AppError(409, "ALREADY_SUSPENDED", "This user is already suspended.")
        user.status = UserStatus.SUSPENDED
        # Access tokens already fail on the next request (the status is checked every time);
        # revoking refresh tokens means no new ones can be made either.
        revoke_all_for_user(db, user.id)
    else:
        if user.status == UserStatus.ACTIVE:
            raise AppError(409, "ALREADY_ACTIVE", "This user is already active.")
        user.status = UserStatus.ACTIVE
    db.commit()
    return get_user(db, user_id)
