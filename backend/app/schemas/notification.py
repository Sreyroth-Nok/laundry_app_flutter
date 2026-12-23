from pydantic import BaseModel, ConfigDict

from app.schemas.common import LocalDatetime


class NotificationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    type: str
    title: str
    message: str
    order_id: int | None
    shop_id: int | None
    is_read: bool
    created_at: LocalDatetime


class UnreadCountOut(BaseModel):
    unread: int
