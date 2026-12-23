"""PRD 5.2 pricing. Pure functions: no database, easy to test.

    Billable Weight  = max(Weight, Minimum Weight)
    Laundry Subtotal = Billable Weight x Price per Kg     (rounded to $0.01, half up)
    Total            = Laundry Subtotal + Delivery Fee
"""

from dataclasses import dataclass
from decimal import ROUND_HALF_UP, Decimal

CENT = Decimal("0.01")
TENTH_KG = Decimal("0.1")


def round_money(value: Decimal) -> Decimal:
    return value.quantize(CENT, rounding=ROUND_HALF_UP)


def round_weight(value: Decimal) -> Decimal:
    """Actual weights are recorded to 0.1 kg (PRD 5.2)."""
    return value.quantize(TENTH_KG, rounding=ROUND_HALF_UP)


@dataclass(frozen=True)
class PriceBreakdown:
    weight_kg: Decimal
    billable_weight_kg: Decimal
    price_per_kg: Decimal
    subtotal: Decimal
    delivery_fee: Decimal
    total: Decimal


def calculate(
    weight_kg: Decimal,
    price_per_kg: Decimal,
    min_weight_kg: Decimal,
    delivery_fee: Decimal,
) -> PriceBreakdown:
    billable = max(weight_kg, min_weight_kg)
    subtotal = round_money(billable * price_per_kg)
    return PriceBreakdown(
        weight_kg=weight_kg,
        billable_weight_kg=billable,
        price_per_kg=price_per_kg,
        subtotal=subtotal,
        delivery_fee=delivery_fee,
        total=subtotal + delivery_fee,
    )
