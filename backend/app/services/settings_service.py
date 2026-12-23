"""Platform settings stored in the platform_settings table (key/value)."""

from decimal import Decimal, InvalidOperation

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
