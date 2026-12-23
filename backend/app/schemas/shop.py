from datetime import time
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator

from app.core.phone import normalize_phone
from app.schemas.auth import RegisterRequest
from app.schemas.common import Latitude, LocalDatetime, Longitude, Money, RadiusKm, WeightKg
from app.schemas.review import ReviewOut
from app.schemas.service import ServiceOut

# ---------- Input ----------


class _ShopBasics(BaseModel):
    name: str = Field(min_length=2, max_length=150)
    description: str | None = Field(default=None, max_length=2000)
    email: EmailStr | None = None
    address: str = Field(min_length=5, max_length=500)
    latitude: Latitude
    longitude: Longitude

    @field_validator("name", "address")
    @classmethod
    def _strip(cls, v: str) -> str:
        return v.strip()

    @field_validator("email")
    @classmethod
    def _email(cls, v: str | None) -> str | None:
        return v.lower() if v else None


class ShopCreate(_ShopBasics):
    phone: str | None = Field(default=None, description="Shop phone. Defaults to the owner's phone.")

    @field_validator("phone")
    @classmethod
    def _phone(cls, v: str | None) -> str | None:
        return normalize_phone(v) if v else None


class ShopRegisterRequest(BaseModel):
    """FR-07: creates the SHOP_OWNER account and the shop (status PENDING) together."""

    owner: RegisterRequest
    shop: ShopCreate


class ShopUpdate(_ShopBasics):
    """PUT /my-shop: the dashboard sends the whole form."""

    phone: str
    service_radius_km: RadiusKm
    delivery_fee: Money
    min_weight_kg: WeightKg

    @field_validator("phone")
    @classmethod
    def _phone(cls, v: str) -> str:
        return normalize_phone(v)


class OpeningHoursDay(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    day_of_week: int = Field(ge=0, le=6, description="0 = Monday ... 6 = Sunday")
    is_closed: bool = False
    open_time: time | None = None
    close_time: time | None = None

    @model_validator(mode="after")
    def _check_times(self) -> "OpeningHoursDay":
        if self.is_closed:
            self.open_time = self.close_time = None
            return self
        if self.open_time is None or self.close_time is None:
            raise ValueError("open_time and close_time are required unless is_closed is true")
        if self.close_time <= self.open_time:
            raise ValueError("close_time must be after open_time (overnight hours are not supported)")
        return self


class OpeningHoursUpdate(BaseModel):
    days: list[OpeningHoursDay] = Field(min_length=7, max_length=7)

    @field_validator("days")
    @classmethod
    def _one_per_day(cls, v: list[OpeningHoursDay]) -> list[OpeningHoursDay]:
        if {d.day_of_week for d in v} != set(range(7)):
            raise ValueError("Give exactly one entry for each day_of_week 0-6")
        return sorted(v, key=lambda d: d.day_of_week)


class ShopStatusChange(BaseModel):
    action: Literal["approve", "reject", "suspend", "reactivate"]
    reason: str | None = Field(default=None, max_length=1000)


# ---------- Output ----------


class ShopOut(BaseModel):
    """The shop as its owner, its staff and the Super Admin see it."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    description: str | None
    phone: str
    email: str | None
    address: str
    latitude: Latitude
    longitude: Longitude
    image_url: str | None
    has_document: bool
    service_radius_km: RadiusKm
    delivery_fee: Money
    min_weight_kg: WeightKg
    avg_rating: Decimal
    review_count: int
    status: str
    status_reason: str | None
    is_open_now: bool
    opening_hours: list[OpeningHoursDay]
    created_at: LocalDatetime


class OwnerOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    phone: str
    email: str | None
    status: str


class AdminShopOut(ShopOut):
    owner: OwnerOut
    active_service_count: int


class AdminShopSummary(BaseModel):
    id: int
    name: str
    address: str
    status: str
    owner_name: str
    owner_phone: str
    created_at: LocalDatetime


class ShopPublicSummary(BaseModel):
    """One row of the customer's shop list."""

    id: int
    name: str
    image_url: str | None
    address: str
    latitude: Latitude
    longitude: Longitude
    avg_rating: Decimal
    review_count: int
    min_price_per_kg: Money
    delivery_fee: Money
    min_weight_kg: WeightKg
    is_open_now: bool
    distance_km: float | None = Field(description="Only when lat/lng are given")


class ShopPublicDetail(BaseModel):
    """FR-16: shop details page."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    description: str | None
    phone: str
    email: str | None
    image_url: str | None
    address: str
    latitude: Latitude
    longitude: Longitude
    service_radius_km: RadiusKm
    delivery_fee: Money
    min_weight_kg: WeightKg
    avg_rating: Decimal
    review_count: int
    is_open_now: bool
    opening_hours: list[OpeningHoursDay]
    services: list[ServiceOut]
    recent_reviews: list[ReviewOut] = []
