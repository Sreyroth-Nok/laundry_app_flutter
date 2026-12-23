"""What customers can see: the shop list and shop details (PRD 4.3)."""

from dataclasses import dataclass
from decimal import Decimal

from sqlalchemy import ColumnElement, and_, exists, func, literal, select
from sqlalchemy.orm import Session, selectinload

from app.core.errors import AppError
from app.models import Service, Shop
from app.models.enums import ShopStatus

EARTH_RADIUS_KM = 6371


def visible_to_customers() -> ColumnElement[bool]:
    """FR-11/12: approved AND has at least one active service."""
    return and_(
        Shop.status == ShopStatus.APPROVED,
        exists().where(Service.shop_id == Shop.id, Service.is_active.is_(True)),
    )


def _distance_km(lat: Decimal, lng: Decimal) -> ColumnElement[float]:
    """Haversine formula, computed by the database: straight-line distance in km."""
    lat_r, lng_r = func.radians(literal(lat)), func.radians(literal(lng))
    shop_lat, shop_lng = func.radians(Shop.latitude), func.radians(Shop.longitude)
    a = func.pow(func.sin((shop_lat - lat_r) / 2), 2) + func.cos(lat_r) * func.cos(shop_lat) * func.pow(
        func.sin((shop_lng - lng_r) / 2), 2
    )
    return EARTH_RADIUS_KM * 2 * func.asin(func.sqrt(a))


@dataclass
class ShopSearch:
    q: str | None = None
    lat: Decimal | None = None
    lng: Decimal | None = None
    sort: str | None = None  # distance | price | rating | name
    min_rating: Decimal | None = None
    max_price: Decimal | None = None


@dataclass
class ShopRow:
    shop: Shop
    min_price_per_kg: Decimal
    distance_km: float | None


def search_shops(db: Session, s: ShopSearch, *, offset: int, limit: int) -> tuple[list[ShopRow], int]:
    if (s.lat is None) != (s.lng is None):
        raise AppError(422, "VALIDATION_ERROR", "Give both lat and lng, or neither.")
    has_location = s.lat is not None
    sort = s.sort or ("distance" if has_location else "rating")
    if sort == "distance" and not has_location:
        raise AppError(422, "VALIDATION_ERROR", "Sorting by distance needs lat and lng.")

    min_price = (
        select(func.min(Service.price_per_kg))
        .where(Service.shop_id == Shop.id, Service.is_active.is_(True))
        .correlate(Shop)
        .scalar_subquery()
    )
    distance = _distance_km(s.lat, s.lng) if has_location else literal(None)

    stmt = select(Shop, min_price.label("min_price"), distance.label("distance")).where(
        visible_to_customers()
    )
    if s.q:
        stmt = stmt.where(Shop.name.contains(s.q.strip(), autoescape=True))
    if s.min_rating is not None:
        stmt = stmt.where(Shop.avg_rating >= s.min_rating)
    if s.max_price is not None:
        stmt = stmt.where(min_price <= s.max_price)
    if has_location:
        # FR-15: only shops whose service area covers the customer.
        stmt = stmt.where(distance <= Shop.service_radius_km)

    total = db.scalar(select(func.count()).select_from(stmt.order_by(None).subquery())) or 0

    order = {
        "distance": [distance.asc()],
        "price": [min_price.asc()],
        "rating": [Shop.avg_rating.desc(), Shop.review_count.desc()],
        "name": [Shop.name.asc()],
    }[sort]
    stmt = (
        stmt.order_by(*order, Shop.id)  # Shop.id keeps paging stable when values tie
        .options(selectinload(Shop.opening_hours))
        .offset(offset)
        .limit(limit)
    )
    rows = [
        ShopRow(shop=shop, min_price_per_kg=price, distance_km=round(dist, 2) if dist is not None else None)
        for shop, price, dist in db.execute(stmt).all()
    ]
    return rows, total


def get_visible_shop(db: Session, shop_id: int) -> Shop:
    shop = db.scalar(
        select(Shop)
        .where(Shop.id == shop_id, visible_to_customers())
        .options(selectinload(Shop.opening_hours), selectinload(Shop.services))
    )
    if shop is None:
        raise AppError(404, "SHOP_NOT_FOUND", "Shop not found.")
    return shop
