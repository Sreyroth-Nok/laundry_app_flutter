from pydantic import BaseModel, Field, field_validator

from app.schemas.common import LocalDatetime


class ReviewIn(BaseModel):
    rating: int = Field(ge=1, le=5)
    comment: str | None = Field(default=None, max_length=500)

    @field_validator("comment")
    @classmethod
    def _blank_is_none(cls, v: str | None) -> str | None:
        v = v.strip() if v else None
        return v or None


class ReviewOut(BaseModel):
    """Public view. Only a short name is shown, e.g. "Sok D.", never the phone or full name."""

    id: int
    rating: int
    comment: str | None
    customer_name: str
    created_at: LocalDatetime


class ShopReviewOut(ReviewOut):
    """The shop's own view of its reviews."""

    order_number: str
    is_hidden: bool


class AdminReviewOut(BaseModel):
    id: int
    rating: int
    comment: str | None
    shop_id: int
    shop_name: str
    customer_id: int
    customer_name: str
    order_number: str
    is_hidden: bool
    created_at: LocalDatetime


class HiddenIn(BaseModel):
    hidden: bool
