from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.common import PricePerKg


class ServiceIn(BaseModel):
    """Body for creating or editing a laundry service."""

    name: str = Field(min_length=2, max_length=100)
    description: str | None = Field(default=None, max_length=1000)
    price_per_kg: PricePerKg

    @field_validator("name")
    @classmethod
    def _strip(cls, v: str) -> str:
        v = v.strip()
        if len(v) < 2:
            raise ValueError("Name must be at least 2 characters")
        return v


class ServiceActiveIn(BaseModel):
    is_active: bool


class ServiceOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    description: str | None
    price_per_kg: PricePerKg
    is_active: bool
