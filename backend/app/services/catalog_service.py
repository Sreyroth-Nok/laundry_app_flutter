"""A shop's laundry services and prices (PRD 4.4)."""

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.models import Service, Shop
from app.schemas.service import ServiceIn


def list_services(db: Session, shop: Shop, *, active_only: bool = False) -> list[Service]:
    stmt = select(Service).where(Service.shop_id == shop.id).order_by(Service.id)
    if active_only:
        stmt = stmt.where(Service.is_active.is_(True))
    return list(db.scalars(stmt))


def get_own_service(db: Session, shop: Shop, service_id: int) -> Service:
    """Data isolation: a service of another shop looks exactly like one that doesn't exist."""
    service = db.get(Service, service_id)
    if service is None or service.shop_id != shop.id:
        raise AppError(404, "SERVICE_NOT_FOUND", "Service not found.")
    return service


def _check_name_free(db: Session, shop: Shop, name: str, exclude_id: int | None = None) -> None:
    stmt = select(Service.id).where(Service.shop_id == shop.id, Service.name == name)
    if exclude_id is not None:
        stmt = stmt.where(Service.id != exclude_id)
    if db.scalar(stmt) is not None:
        raise AppError(409, "SERVICE_NAME_TAKEN", "This shop already has a service with that name.")


def create_service(db: Session, shop: Shop, data: ServiceIn) -> Service:
    _check_name_free(db, shop, data.name)
    service = Service(shop_id=shop.id, is_active=True, **data.model_dump())
    db.add(service)
    db.commit()
    return service


def update_service(db: Session, shop: Shop, service_id: int, data: ServiceIn) -> Service:
    """A new price only affects new orders: orders keep their own copy (FR-18, FR-27)."""
    service = get_own_service(db, shop, service_id)
    _check_name_free(db, shop, data.name, exclude_id=service.id)
    for field, value in data.model_dump().items():
        setattr(service, field, value)
    db.commit()
    return service


def set_service_active(db: Session, shop: Shop, service_id: int, is_active: bool) -> Service:
    """Services are deactivated, never deleted, because past orders point to them (FR-19)."""
    service = get_own_service(db, shop, service_id)
    service.is_active = is_active
    db.commit()
    return service
