"""/api/shops: what customers see. No login needed to browse."""

from decimal import Decimal
from typing import Annotated, Literal

from fastapi import APIRouter, Query

from app.api.deps import DbSession, Pagination
from app.core.timeutil import now_local
from app.models import Service
from app.schemas.common import Page
from app.schemas.order import SlotDayOut, SlotOut
from app.schemas.review import ReviewOut
from app.schemas.service import ServiceOut
from app.schemas.shop import ShopPublicDetail, ShopPublicSummary
from app.services import discovery_service, review_service, slot_service
from app.services.discovery_service import ShopSearch

router = APIRouter(prefix="/shops", tags=["shops"])


@router.get("", response_model=Page[ShopPublicSummary])
def list_shops(
    db: DbSession,
    paging: Pagination,
    q: Annotated[str | None, Query(max_length=100, description="Search by shop name")] = None,
    lat: Annotated[Decimal | None, Query(ge=-90, le=90)] = None,
    lng: Annotated[Decimal | None, Query(ge=-180, le=180)] = None,
    sort: Literal["distance", "price", "rating", "name"] | None = None,
    min_rating: Annotated[Decimal | None, Query(ge=0, le=5)] = None,
    max_price: Annotated[Decimal | None, Query(gt=0, description="Max price per kg")] = None,
) -> Page[ShopPublicSummary]:
    """FR-12 to FR-15. With lat/lng: only shops whose service area covers that point,
    sorted by distance by default. Without: sorted by rating."""
    rows, total = discovery_service.search_shops(
        db,
        ShopSearch(q=q, lat=lat, lng=lng, sort=sort, min_rating=min_rating, max_price=max_price),
        offset=paging.offset,
        limit=paging.page_size,
    )
    items = [
        ShopPublicSummary(
            id=r.shop.id,
            name=r.shop.name,
            image_url=r.shop.image_url,
            address=r.shop.address,
            latitude=r.shop.latitude,
            longitude=r.shop.longitude,
            avg_rating=r.shop.avg_rating,
            review_count=r.shop.review_count,
            min_price_per_kg=r.min_price_per_kg,
            delivery_fee=r.shop.delivery_fee,
            min_weight_kg=r.shop.min_weight_kg,
            is_open_now=r.shop.is_open_now,
            distance_km=r.distance_km,
        )
        for r in rows
    ]
    return Page(items=items, total=total, page=paging.page, page_size=paging.page_size)


@router.get("/{shop_id}", response_model=ShopPublicDetail)
def get_shop(shop_id: int, db: DbSession) -> ShopPublicDetail:
    shop = discovery_service.get_visible_shop(db, shop_id)
    detail = ShopPublicDetail.model_validate(shop)
    detail.services = [s for s in detail.services if s.is_active]
    detail.recent_reviews, _ = review_service.list_public(db, shop.id, offset=0, limit=3)
    return detail


@router.get("/{shop_id}/services", response_model=list[ServiceOut])
def get_shop_services(shop_id: int, db: DbSession) -> list[Service]:
    shop = discovery_service.get_visible_shop(db, shop_id)
    return [s for s in shop.services if s.is_active]


@router.get("/{shop_id}/pickup-slots", response_model=list[SlotDayOut])
def get_pickup_slots(shop_id: int, db: DbSession) -> list[SlotDayOut]:
    """FR-22: bookable 2-hour pickup windows from today to 7 days ahead, in Cambodia time.
    A day the shop is closed has an empty list."""
    shop = discovery_service.get_visible_shop(db, shop_id)
    return [
        SlotDayOut(date=day, slots=[SlotOut(start=s, end=e) for s, e in slots])
        for day, slots in slot_service.available_slots(shop.opening_hours, now_local())
    ]


@router.get("/{shop_id}/reviews", response_model=Page[ReviewOut])
def get_shop_reviews(shop_id: int, db: DbSession, paging: Pagination) -> Page[ReviewOut]:
    """FR-51: newest first. Hidden reviews are left out."""
    discovery_service.get_visible_shop(db, shop_id)
    items, total = review_service.list_public(db, shop_id, offset=paging.offset, limit=paging.page_size)
    return Page(items=items, total=total, page=paging.page, page_size=paging.page_size)
