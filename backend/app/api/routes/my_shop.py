"""/api/my-shop: the shop dashboard. Every route gets the caller's OWN shop from
ShopCtx / ShopOwnerCtx (PRD 3.5); there is never a shop id in the URL."""

from datetime import date
from typing import Annotated

from fastapi import APIRouter, Query, Response, UploadFile, status

from app.api.deps import DbSession, Pagination, ShopCtx, ShopOwnerCtx
from app.api.routes.files import file_response
from app.models import Service, Shop
from app.models.enums import OrderStatus
from app.schemas.common import Page
from app.schemas.order import OrderSummaryOut
from app.schemas.report import ShopReportOut
from app.schemas.review import ShopReviewOut
from app.schemas.service import ServiceActiveIn, ServiceIn, ServiceOut
from app.schemas.shop import OpeningHoursUpdate, ShopOut, ShopUpdate
from app.schemas.staff import StaffCreate, StaffOut
from app.services import (
    catalog_service,
    order_service,
    report_service,
    review_service,
    shop_service,
    staff_service,
    upload_service,
)

router = APIRouter(prefix="/my-shop", tags=["my-shop"])


# ---------- Shop profile (GET: owner and staff; changes: owner only) ----------

@router.get("", response_model=ShopOut)
def get_my_shop(ctx: ShopCtx) -> Shop:
    return ctx.shop


@router.put("", response_model=ShopOut)
def update_my_shop(data: ShopUpdate, ctx: ShopOwnerCtx, db: DbSession) -> Shop:
    return shop_service.update_shop(db, ctx.shop, data)


@router.put("/opening-hours", response_model=ShopOut)
def set_opening_hours(data: OpeningHoursUpdate, ctx: ShopOwnerCtx, db: DbSession) -> Shop:
    return shop_service.set_opening_hours(db, ctx.shop, data)


@router.post("/resubmit", response_model=ShopOut)
def resubmit(ctx: ShopOwnerCtx, db: DbSession) -> Shop:
    return shop_service.resubmit(db, ctx.shop)


@router.post("/image", response_model=ShopOut)
def upload_image(file: UploadFile, ctx: ShopOwnerCtx, db: DbSession) -> Shop:
    ctx.shop.image_url = upload_service.save_shop_image(db, ctx.shop.id, file, ctx.shop.image_url)
    db.commit()
    return ctx.shop


@router.post("/document", response_model=ShopOut)
def upload_document(file: UploadFile, ctx: ShopOwnerCtx, db: DbSession) -> Shop:
    ctx.shop.document_url = upload_service.save_shop_document(db, ctx.shop.id, file, ctx.shop.document_url)
    db.commit()
    return ctx.shop


@router.get("/document", response_class=Response)
def get_document(ctx: ShopOwnerCtx, db: DbSession) -> Response:
    return file_response(upload_service.private_file(db, ctx.shop.document_url), public=False)


# ---------- Services and prices ----------

@router.get("/services", response_model=list[ServiceOut])
def list_services(ctx: ShopCtx, db: DbSession) -> list[Service]:
    return catalog_service.list_services(db, ctx.shop)


@router.post("/services", status_code=status.HTTP_201_CREATED, response_model=ServiceOut)
def create_service(data: ServiceIn, ctx: ShopOwnerCtx, db: DbSession) -> Service:
    return catalog_service.create_service(db, ctx.shop, data)


@router.put("/services/{service_id}", response_model=ServiceOut)
def update_service(service_id: int, data: ServiceIn, ctx: ShopOwnerCtx, db: DbSession) -> Service:
    return catalog_service.update_service(db, ctx.shop, service_id, data)


@router.patch("/services/{service_id}/active", response_model=ServiceOut)
def set_service_active(
    service_id: int, data: ServiceActiveIn, ctx: ShopOwnerCtx, db: DbSession
) -> Service:
    return catalog_service.set_service_active(db, ctx.shop, service_id, data.is_active)


# ---------- Staff (owner only) ----------

@router.get("/staff", response_model=list[StaffOut])
def list_staff(ctx: ShopOwnerCtx, db: DbSession) -> list[StaffOut]:
    return staff_service.list_staff(db, ctx.shop)


@router.post("/staff", status_code=status.HTTP_201_CREATED, response_model=StaffOut)
def add_staff(data: StaffCreate, ctx: ShopOwnerCtx, db: DbSession) -> StaffOut:
    return staff_service.add_staff(db, ctx.shop, data)


@router.delete("/staff/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_staff(user_id: int, ctx: ShopOwnerCtx, db: DbSession) -> None:
    staff_service.remove_staff(db, ctx.shop, user_id)


# ---------- Orders (owner and staff) ----------

@router.get("/orders", response_model=Page[OrderSummaryOut])
def list_orders(
    ctx: ShopCtx,
    db: DbSession,
    paging: Pagination,
    status: OrderStatus | None = None,
    date_from: Annotated[date | None, Query(alias="from", description="Booking date, Cambodia time")] = None,
    date_to: Annotated[date | None, Query(alias="to")] = None,
) -> Page[OrderSummaryOut]:
    """FR-30: this shop's orders, newest first. Poll with ?status=PENDING for new ones."""
    items, total = order_service.list_shop_orders(
        db, ctx.shop, status=status, date_from=date_from, date_to=date_to,
        offset=paging.offset, limit=paging.page_size,
    )
    return Page(items=items, total=total, page=paging.page, page_size=paging.page_size)


# ---------- Reviews (owner and staff) ----------

@router.get("/reviews", response_model=Page[ShopReviewOut])
def list_reviews(ctx: ShopCtx, db: DbSession, paging: Pagination) -> Page[ShopReviewOut]:
    """All of this shop's reviews, including ones the Super Admin hid (marked is_hidden)."""
    items, total = review_service.list_for_shop(db, ctx.shop, offset=paging.offset, limit=paging.page_size)
    return Page(items=items, total=total, page=paging.page, page_size=paging.page_size)


# ---------- Reports (owner only) ----------

@router.get("/reports", response_model=ShopReportOut)
def get_report(
    ctx: ShopOwnerCtx,
    db: DbSession,
    date_from: Annotated[date | None, Query(alias="from", description="Default: 29 days before 'to'")] = None,
    date_to: Annotated[date | None, Query(alias="to", description="Default: today (Cambodia)")] = None,
) -> ShopReportOut:
    """FR-54: orders by status, paid revenue, kg processed and revenue per day."""
    return report_service.shop_report(db, ctx.shop, report_service.resolve_range(date_from, date_to))
