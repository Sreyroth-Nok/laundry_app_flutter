"""Platform settings the Super Admin can change (PRD 5.3)."""

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.common import LocalDatetime, Percent, PercentOut


class PlatformSettingsOut(BaseModel):
    price_approval_threshold_pct: PercentOut = Field(
        description="A final price MORE than this % above the estimate needs the customer's approval.",
    )
    updated_at: LocalDatetime | None = Field(description="Last change; null while every value is the default.")


class PlatformSettingsIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    price_approval_threshold_pct: Percent = Field(description="0-100, one decimal place.")
