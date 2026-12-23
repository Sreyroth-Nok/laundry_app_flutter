"""Customer addresses (FR-04). Orders copy the address text, so editing or
deleting an address never changes an existing order."""

from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.models import Address, User
from app.schemas.address import AddressIn

MAX_ADDRESSES = 20


def list_addresses(db: Session, user: User) -> list[Address]:
    return list(
        db.scalars(
            select(Address)
            .where(Address.user_id == user.id)
            .order_by(Address.is_default.desc(), Address.id)
        )
    )


def get_own_address(db: Session, user: User, address_id: int) -> Address:
    address = db.get(Address, address_id)
    if address is None or address.user_id != user.id:
        raise AppError(404, "ADDRESS_NOT_FOUND", "Address not found.")
    return address


def _clear_default(db: Session, user: User) -> None:
    db.execute(update(Address).where(Address.user_id == user.id).values(is_default=False))


def create_address(db: Session, user: User, data: AddressIn) -> Address:
    count = db.scalar(select(func.count()).select_from(Address).where(Address.user_id == user.id)) or 0
    if count >= MAX_ADDRESSES:
        raise AppError(409, "TOO_MANY_ADDRESSES", f"You can save up to {MAX_ADDRESSES} addresses.")

    is_default = data.is_default or count == 0  # the first address is the default
    if is_default:
        _clear_default(db, user)
    address = Address(user_id=user.id, **data.model_dump(exclude={"is_default"}), is_default=is_default)
    db.add(address)
    db.commit()
    return address


def update_address(db: Session, user: User, address_id: int, data: AddressIn) -> Address:
    address = get_own_address(db, user, address_id)
    if data.is_default and not address.is_default:
        _clear_default(db, user)
    for field, value in data.model_dump(exclude={"is_default"}).items():
        setattr(address, field, value)
    # Turning the default off is ignored: there is always one default while addresses exist.
    address.is_default = address.is_default or data.is_default
    db.commit()
    db.refresh(address)
    return address


def delete_address(db: Session, user: User, address_id: int) -> None:
    address = get_own_address(db, user, address_id)
    was_default = address.is_default
    db.delete(address)
    db.flush()
    if was_default:
        newest = db.scalar(
            select(Address).where(Address.user_id == user.id).order_by(Address.id.desc()).limit(1)
        )
        if newest is not None:
            newest.is_default = True
    db.commit()
