"""In-app notifications (PRD 4.9). Push notifications can be added later
on top of the same rows."""

from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.models import Notification, User


def notify(
    db: Session,
    user_id: int,
    type_: str,
    title: str,
    message: str,
    *,
    shop_id: int | None = None,
    order_id: int | None = None,
) -> None:
    """Add an in-app notification. Saved by the caller's commit,
    so it is only stored if the change it describes is stored too."""
    db.add(
        Notification(
            user_id=user_id,
            type=type_,
            title=title,
            message=message,
            shop_id=shop_id,
            order_id=order_id,
        )
    )


def list_for_user(db: Session, user: User, *, unread_only: bool, offset: int, limit: int):
    stmt = select(Notification).where(Notification.user_id == user.id)
    if unread_only:
        stmt = stmt.where(Notification.is_read.is_(False))
    total = db.scalar(select(func.count()).select_from(stmt.subquery())) or 0
    items = db.scalars(
        stmt.order_by(Notification.created_at.desc(), Notification.id.desc()).offset(offset).limit(limit)
    ).all()
    return list(items), total


def unread_count(db: Session, user: User) -> int:
    """Cheap enough to poll for the badge: uses the (user_id, is_read, created_at) index."""
    return db.scalar(
        select(func.count()).select_from(Notification).where(
            Notification.user_id == user.id, Notification.is_read.is_(False)
        )
    ) or 0


def mark_read(db: Session, user: User, notification_id: int) -> Notification:
    note = db.get(Notification, notification_id)
    if note is None or note.user_id != user.id:
        raise AppError(404, "NOTIFICATION_NOT_FOUND", "Notification not found.")
    note.is_read = True
    db.commit()
    return note


def mark_all_read(db: Session, user: User) -> int:
    result = db.execute(
        update(Notification)
        .where(Notification.user_id == user.id, Notification.is_read.is_(False))
        .values(is_read=True)
    )
    db.commit()
    return result.rowcount
