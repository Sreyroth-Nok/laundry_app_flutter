"""/api/me/addresses: a customer's saved addresses (FR-04)."""

from typing import Annotated

from fastapi import APIRouter, Depends, status

from app.api.deps import DbSession, require_roles
from app.models import Address, User
from app.models.enums import UserRole
from app.schemas.address import AddressIn, AddressOut
from app.services import address_service

router = APIRouter(prefix="/me/addresses", tags=["addresses"])

Customer = Annotated[User, Depends(require_roles(UserRole.CUSTOMER))]


@router.get("", response_model=list[AddressOut])
def list_addresses(user: Customer, db: DbSession) -> list[Address]:
    return address_service.list_addresses(db, user)


@router.post("", status_code=status.HTTP_201_CREATED, response_model=AddressOut)
def create_address(data: AddressIn, user: Customer, db: DbSession) -> Address:
    return address_service.create_address(db, user, data)


@router.put("/{address_id}", response_model=AddressOut)
def update_address(address_id: int, data: AddressIn, user: Customer, db: DbSession) -> Address:
    return address_service.update_address(db, user, address_id, data)


@router.delete("/{address_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_address(address_id: int, user: Customer, db: DbSession) -> None:
    address_service.delete_address(db, user, address_id)
