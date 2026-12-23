"""Platform settings stored in the platform_settings table (key/value)."""

from decimal import Decimal, InvalidOperation

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import PlatformSetting

PRICE_APPROVAL_THRESHOLD_PCT = "price_approval_threshold_pct"
DEFAULTS = {PRICE_APPROVAL_THRESHOLD_PCT: Decimal("20")}


def get_decimal(db: Session, key: str) -> Decimal:
    row = db.get(PlatformSetting, key)
    if row is not None:
        try:
            return Decimal(row.value)
        except InvalidOperation:
            pass  # a bad value falls back to the default rather than breaking orders
    return DEFAULTS[key]


def read_all(db: Session) -> dict:
    """Every setting with the value in force (the default when unset), and when one last changed."""
    updated = db.scalars(
        select(PlatformSetting.updated_at).where(PlatformSetting.key.in_(DEFAULTS)).order_by(PlatformSetting.updated_at.desc())
    ).first()
    return {**{key: get_decimal(db, key) for key in DEFAULTS}, "updated_at": updated}


def update(db: Session, values: dict[str, Decimal]) -> dict:
    """Save the given settings. Takes effect at once: the next weighing uses the new threshold.
    Orders already waiting for the customer's approval stay waiting."""
    for key, value in values.items():
        if key not in DEFAULTS:
            raise KeyError(key)
        text = format(value.normalize(), "f")  # "25", "12.5": no float noise, no exponent
        row = db.get(PlatformSetting, key)
        if row is None:
            db.add(PlatformSetting(key=key, value=text))
        elif row.value != text:
            row.value = text
        # same value: nothing to write, updated_at keeps the time of the real change
    db.commit()
    return read_all(db)
