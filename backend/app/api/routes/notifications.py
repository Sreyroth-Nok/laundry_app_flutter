"""/api/notifications: the caller's own in-app notifications (PRD 4.9). Any logged-in role."""

from fastapi import APIRouter

from app.api.deps import CurrentUser, DbSession, Pagination
from app.models import Notification
from app.schemas.common import Page
from app.schemas.notification import NotificationOut, UnreadCountOut
from app.services import notification_service

router = APIRouter(prefix="/notifications", tags=["notifications"])


@router.get("", response_model=Page[NotificationOut])
def list_notifications(user: CurrentUser, db: DbSession, paging: Pagination, unread: bool = False) -> Page[NotificationOut]:
    """Newest first. ?unread=true for unread only."""
    items, total = notification_service.list_for_user(
        db, user, unread_only=unread, offset=paging.offset, limit=paging.page_size
    )
    return Page(
        items=[NotificationOut.model_validate(n) for n in items],
        total=total, page=paging.page, page_size=paging.page_size,
    )


@router.get("/unread-count", response_model=UnreadCountOut)
def get_unread_count(user: CurrentUser, db: DbSession) -> UnreadCountOut:
    """For the badge on the bell icon. Poll this (it's cheap), not the full list."""
    return UnreadCountOut(unread=notification_service.unread_count(db, user))


@router.patch("/read-all", response_model=UnreadCountOut)
def mark_all_read(user: CurrentUser, db: DbSession) -> UnreadCountOut:
    notification_service.mark_all_read(db, user)
    return UnreadCountOut(unread=0)


@router.patch("/{notification_id}/read", response_model=NotificationOut)
def mark_read(notification_id: int, user: CurrentUser, db: DbSession) -> Notification:
    return notification_service.mark_read(db, user, notification_id)
