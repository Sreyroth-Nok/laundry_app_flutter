from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.common import Latitude, Longitude


class AddressIn(BaseModel):
    label: str = Field(min_length=1, max_length=50, examples=["Home"])
    address_detail: str = Field(min_length=5, max_length=500)
    latitude: Latitude
    longitude: Longitude
    is_default: bool = False

    @field_validator("label", "address_detail")
    @classmethod
    def _strip(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("Must not be empty")
        return v


class AddressOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    label: str
    address_detail: str
    latitude: Latitude
    longitude: Longitude
    is_default: bool
