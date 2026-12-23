from datetime import date, timedelta
from decimal import Decimal
from typing import Annotated, Literal

from pydantic import AfterValidator, AwareDatetime, BaseModel, Field, model_validator

from app.models.enums import OrderStatus
from app.schemas.common import KgOut, Latitude, LocalDatetime, Longitude, MoneyOut, PricePerKg


def _half_kg_steps(v: Decimal) -> Decimal:
    if (v * 2) % 1 != 0:
        raise ValueError("Estimated weight must be in steps of 0.5 kg")
    return v


# FR-21: 1 to 50 kg, in steps of 0.5 kg
EstimatedWeight = Annotated[Decimal, Field(ge=1, le=50), AfterValidator(_half_kg_steps)]


# ---------- Pickup slots ----------

class SlotOut(BaseModel):
    start: LocalDatetime
    end: LocalDatetime


class SlotDayOut(BaseModel):
    date: date
    slots: list[SlotOut]


# ---------- Price ----------

class QuoteRequest(BaseModel):
    service_id: int
    estimated_weight: EstimatedWeight


class PriceBreakdownOut(BaseModel):
    """PRD 5.2: total = max(weight, minimum) x price per kg + delivery fee."""

    weight_kg: KgOut
    billable_weight_kg: KgOut
    price_per_kg: PricePerKg
    subtotal: MoneyOut
    delivery_fee: MoneyOut
    total: MoneyOut


class QuoteOut(BaseModel):
    shop_id: int
    service_id: int
    service_name: str
    estimate: PriceBreakdownOut


# ---------- Orders: input ----------

class OrderCreate(BaseModel):
    service_id: int = Field(description="The shop is the service's shop (FR-20: one shop, one service)")
    estimated_weight: EstimatedWeight
    pickup_address_id: int
    delivery_address_id: int
    pickup_slot_start: AwareDatetime = Field(
        description="Start of a slot from GET /shops/{id}/pickup-slots, with its offset, e.g. 2026-12-23T09:00:00+07:00"
    )
    notes: str | None = Field(default=None, max_length=500)


class ReasonIn(BaseModel):
    reason: str = Field(min_length=3, max_length=500)


class DecisionIn(BaseModel):
    approve: bool
    note: str | None = Field(default=None, max_length=500)


class WeightIn(BaseModel):
    actual_weight: Annotated[Decimal, Field(gt=0, le=100, description="kg, rounded to 0.1")]


class DeliverySlotIn(BaseModel):
    start: AwareDatetime
    end: AwareDatetime

    @model_validator(mode="after")
    def _check(self) -> "DeliverySlotIn":
        if self.end <= self.start:
            raise ValueError("end must be after start")
        if self.end - self.start > timedelta(hours=4):
            raise ValueError("A delivery slot can be at most 4 hours long")
        return self


class PaymentStatusIn(BaseModel):
    status: Literal["PAID"] = Field(description="COD: mark the cash as collected")


class OrderStatusUpdate(BaseModel):
    status: OrderStatus
    reason: str | None = Field(default=None, max_length=500, description="Required when rejecting")
    note: str | None = Field(default=None, max_length=500)


# ---------- Orders: output ----------

class PartyOut(BaseModel):
    id: int
    name: str
    phone: str


class PaymentOut(BaseModel):
    id: int
    method: str
    status: str
    amount: MoneyOut
    paid_at: LocalDatetime | None


class OrderAddressOut(BaseModel):
    address: str
    latitude: Latitude
    longitude: Longitude


class OrderOut(BaseModel):
    id: int
    order_number: str
    status: str
    shop: PartyOut
    customer: PartyOut
    service_id: int
    service_name: str
    estimated_weight: KgOut
    actual_weight: KgOut | None
    estimate: PriceBreakdownOut
    final: PriceBreakdownOut | None
    price_difference: Decimal | None = Field(description="final total - estimated total (can be negative)")
    pickup: OrderAddressOut
    delivery: OrderAddressOut
    pickup_slot_start: LocalDatetime
    pickup_slot_end: LocalDatetime
    delivery_slot_start: LocalDatetime | None
    delivery_slot_end: LocalDatetime | None
    notes: str | None
    reject_reason: str | None
    cancel_reason: str | None
    payment: PaymentOut | None
    can_review: bool = Field(description="COMPLETED, not reviewed yet, within 30 days")
    created_at: LocalDatetime
    updated_at: LocalDatetime


class OrderSummaryOut(BaseModel):
    id: int
    order_number: str
    status: str
    shop_name: str
    customer_name: str
    service_name: str
    estimated_weight: KgOut
    estimated_total: MoneyOut
    final_total: MoneyOut | None
    pickup_slot_start: LocalDatetime
    pickup_slot_end: LocalDatetime
    created_at: LocalDatetime


class StatusHistoryOut(BaseModel):
    from_status: str | None
    to_status: str
    changed_by: str | None = Field(description="Name of who made the change; null for the system")
    note: str | None
    created_at: LocalDatetime
