"""/api/admin: Super Admin only. The role check is on the router, so every
route below is protected even if someone forgets to add it."""

from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy import func, select

from app.api.deps import DbSession, Pagination, require_roles
from app.api.routes.files import file_response
from app.models import Shop, User
from app.models.enums import OrderStatus, ShopStatus, UserRole, UserStatus
from app.schemas.common import Page
from app.schemas.order import OrderSummaryOut
from app.schemas.report import AdminDashboardOut, AdminUserOut, UserStatusChange
from app.schemas.review import AdminReviewOut, HiddenIn
from app.schemas.settings import PlatformSettingsIn, PlatformSettingsOut
from app.schemas.shop import AdminShopOut, AdminShopSummary, OwnerOut, ShopOut, ShopStatusChange
from app.services import (
    order_service,
    report_service,
    review_service,
    settings_service,
    shop_service,
    upload_service,
    user_admin_service,
)

router = APIRouter(
    prefix="/admin",
    tags=["admin"],
    dependencies=[Depends(require_roles(UserRole.SUPER_ADMIN))],
)

Admin = Annotated[User, Depends(require_roles(UserRole.SUPER_ADMIN))]
DateFrom = Annotated[date | None, Query(alias="from")]
DateTo = Annotated[date | None, Query(alias="to")]


# ---------- Dashboard ----------

@router.get("/dashboard", response_model=AdminDashboardOut)
def dashboard(db: DbSession, date_from: DateFrom = None, date_to: DateTo = None) -> AdminDashboardOut:
    """FR-55. Default range: the last 30 days, Cambodia time."""
    return report_service.admin_dashboard(db, report_service.resolve_range(date_from, date_to))


def _admin_shop_out(db: DbSession, shop: Shop) -> AdminShopOut:
    return AdminShopOut(
        **ShopOut.model_validate(shop).model_dump(),
        owner=OwnerOut.model_validate(shop.owner),
        active_service_count=shop_service.active_service_count(db, shop.id),
    )


@router.get("/shops", response_model=Page[AdminShopSummary])
def list_shops(
    db: DbSession,
    paging: Pagination,
    status: ShopStatus | None = None,
    q: Annotated[str | None, Query(max_length=100)] = None,
) -> Page[AdminShopSummary]:
    """Pending shops first, then newest first."""
    stmt = select(Shop, User).join(User, User.id == Shop.owner_id)
    if status is not None:
        stmt = stmt.where(Shop.status == status)
    if q:
        stmt = stmt.where(Shop.name.contains(q.strip(), autoescape=True))

    total = db.scalar(select(func.count()).select_from(stmt.subquery())) or 0
    rows = db.execute(
        stmt.order_by((Shop.status == ShopStatus.PENDING).desc(), Shop.created_at.desc(), Shop.id.desc())
        .offset(paging.offset)
        .limit(paging.page_size)
    ).all()
    items = [
        AdminShopSummary(
            id=shop.id,
            name=shop.name,
            address=shop.address,
            status=shop.status,
            owner_name=owner.name,
            owner_phone=owner.phone,
            created_at=shop.created_at,
        )
        for shop, owner in rows
    ]
    return Page(items=items, total=total, page=paging.page, page_size=paging.page_size)


@router.get("/shops/{shop_id}", response_model=AdminShopOut)
def get_shop(shop_id: int, db: DbSession) -> AdminShopOut:
    return _admin_shop_out(db, shop_service.get_shop_or_404(db, shop_id))


@router.get("/shops/{shop_id}/document", response_class=Response)
def get_shop_document(shop_id: int, db: DbSession) -> Response:
    shop = shop_service.get_shop_or_404(db, shop_id)
    return file_response(upload_service.private_file(db, shop.document_url), public=False)


@router.patch("/shops/{shop_id}/status", response_model=AdminShopOut)
def change_shop_status(shop_id: int, data: ShopStatusChange, db: DbSession) -> AdminShopOut:
    """approve / reject (reason) from PENDING; suspend (reason) from APPROVED; reactivate from SUSPENDED."""
    shop = shop_service.get_shop_or_404(db, shop_id)
    shop_service.change_status_by_admin(db, shop, data.action, data.reason)
    return _admin_shop_out(db, shop)


# ---------- Reviews ----------

@router.get("/reviews", response_model=Page[AdminReviewOut])
def list_reviews(
    db: DbSession,
    paging: Pagination,
    shop_id: int | None = None,
    hidden: bool | None = None,
    max_rating: Annotated[int | None, Query(ge=1, le=5, description="e.g. 2 to find bad reviews")] = None,
) -> Page[AdminReviewOut]:
    items, total = review_service.list_admin(
        db, shop_id=shop_id, hidden=hidden, max_rating=max_rating, offset=paging.offset, limit=paging.page_size
    )
    return Page(items=items, total=total, page=paging.page, page_size=paging.page_size)


@router.patch("/reviews/{review_id}/hidden", response_model=AdminReviewOut)
def set_review_hidden(review_id: int, data: HiddenIn, db: DbSession) -> AdminReviewOut:
    """FR-53: hidden reviews disappear from the shop page and stop counting in its rating."""
    review_service.set_hidden(db, review_id, data.hidden)
    return review_service.get_admin_review(db, review_id)


# ---------- Users ----------

@router.get("/users", response_model=Page[AdminUserOut])
def list_users(
    db: DbSession,
    paging: Pagination,
    role: UserRole | None = None,
    status: UserStatus | None = None,
    q: Annotated[str | None, Query(max_length=100, description="Name, email or phone")] = None,
) -> Page[AdminUserOut]:
    items, total = user_admin_service.list_users(
        db, role=role, status=status, q=q, offset=paging.offset, limit=paging.page_size
    )
    return Page(items=items, total=total, page=paging.page, page_size=paging.page_size)


@router.get("/users/{user_id}", response_model=AdminUserOut)
def get_user(user_id: int, db: DbSession) -> AdminUserOut:
    return user_admin_service.get_user(db, user_id)


@router.patch("/users/{user_id}/status", response_model=AdminUserOut)
def change_user_status(user_id: int, data: UserStatusChange, admin: Admin, db: DbSession) -> AdminUserOut:
    """Suspend: the user is logged out everywhere at once. Reactivate: they can log in again."""
    return user_admin_service.change_status(db, admin, user_id, data.action)


# ---------- Orders (read-only) ----------

@router.get("/orders", response_model=Page[OrderSummaryOut])
def list_orders(
    db: DbSession,
    paging: Pagination,
    shop_id: int | None = None,
    status: OrderStatus | None = None,
    q: Annotated[str | None, Query(max_length=30, description="Part of an order number")] = None,
    date_from: DateFrom = None,
    date_to: DateTo = None,
) -> Page[OrderSummaryOut]:
    """Every shop's orders. Open one with GET /api/orders/{id} (Super Admins may read any order)."""
    items, total = order_service.list_all_orders(
        db, shop_id=shop_id, status=status, q=q, date_from=date_from, date_to=date_to,
        offset=paging.offset, limit=paging.page_size,
    )
    return Page(items=items, total=total, page=paging.page, page_size=paging.page_size)


# ---------- Platform settings (PRD 5.3) ----------

@router.get("/settings", response_model=PlatformSettingsOut)
def get_settings(db: DbSession) -> dict:
    """The values in force: a setting nobody has changed shows its default (20 %)."""
    return settings_service.read_all(db)


@router.put("/settings", response_model=PlatformSettingsOut)
def update_settings(data: PlatformSettingsIn, db: DbSession) -> dict:
    """Applies from the next weighing. Orders already waiting for the customer's approval stay waiting."""
    return settings_service.update(db, data.model_dump())
