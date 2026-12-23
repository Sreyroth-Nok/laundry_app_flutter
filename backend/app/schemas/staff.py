from pydantic import BaseModel

from app.schemas.auth import RegisterRequest
from app.schemas.common import LocalDatetime


class StaffCreate(RegisterRequest):
    """The owner creates the staff account: name, phone, optional email, password."""


class StaffOut(BaseModel):
    user_id: int
    name: str
    phone: str
    email: str | None
    status: str
    added_at: LocalDatetime
