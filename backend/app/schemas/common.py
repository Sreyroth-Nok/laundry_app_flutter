from datetime import datetime, timezone
from decimal import ROUND_HALF_UP, Decimal
from typing import Annotated, Generic, TypeVar

from pydantic import AfterValidator, BaseModel, Field, PlainSerializer

from app.core.timeutil import CAMBODIA_TZ

T = TypeVar("T")


def _as_local_iso(value: datetime) -> str:
    if value.tzinfo is None:  # naive values from the database are UTC
        value = value.replace(tzinfo=timezone.utc)
    return value.astimezone(CAMBODIA_TZ).isoformat()


# Every datetime the API returns is Cambodia time with its offset,
# e.g. "2026-12-23T09:00:00+07:00", so apps can show it as is.
LocalDatetime = Annotated[datetime, PlainSerializer(_as_local_iso, return_type=str)]


def _rounded(places: int) -> AfterValidator:
    """Round to a fixed number of decimal places (PRD 5.2: money to $0.01, half up)."""
    exponent = Decimal(1).scaleb(-places)
    return AfterValidator(lambda v: v.quantize(exponent, rounding=ROUND_HALF_UP))


# Decimal values are returned as JSON strings ("1.50") so no precision is lost.
Latitude = Annotated[Decimal, Field(ge=-90, le=90), _rounded(7)]
Longitude = Annotated[Decimal, Field(ge=-180, le=180), _rounded(7)]
Money = Annotated[Decimal, Field(ge=0, le=1000), _rounded(2)]
PricePerKg = Annotated[Decimal, Field(gt=0, le=100), _rounded(2)]
WeightKg = Annotated[Decimal, Field(ge=0, le=50), _rounded(2)]
# Response types: same rounding, no input limits (an order total can exceed the max delivery fee).
KgOut = Annotated[Decimal, _rounded(2)]
MoneyOut = Annotated[Decimal, _rounded(2)]
RadiusKm = Annotated[Decimal, Field(ge=Decimal("0.5"), le=50), _rounded(2)]
Percent = Annotated[Decimal, Field(ge=0, le=100), _rounded(1)]
PercentOut = Annotated[Decimal, _rounded(1)]


class Page(BaseModel, Generic[T]):
    items: list[T]
    total: int
    page: int
    page_size: int
