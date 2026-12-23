from datetime import date
from typing import Literal

from pydantic import BaseModel

from app.schemas.common import KgOut, LocalDatetime, MoneyOut

# ---------- Shop report (FR-54) ----------


class RevenueDay(BaseModel):
    date: date
    paid_orders: int
    revenue: MoneyOut


class ShopReportOut(BaseModel):
    """Orders are counted on the day they were BOOKED.
    Money and kg are counted on the day the cash was COLLECTED (payment paid_at)."""

    date_from: date
    date_to: date
    orders_total: int
    orders_by_status: dict[str, int]
    paid_revenue: MoneyOut
    completed_orders: int
    kg_processed: KgOut
    revenue_per_day: list[RevenueDay]


# ---------- Platform dashboard (FR-55) ----------


class ValueDay(BaseModel):
    date: date
    orders: int
    value: MoneyOut


class AdminDashboardOut(BaseModel):
    """order_value = final price if weighed, else estimate; rejected and cancelled orders excluded."""

    date_from: date
    date_to: date
    shops_by_status: dict[str, int]
    customers_total: int
    new_customers: int
    orders_total: int
    orders_by_status: dict[str, int]
    order_value: MoneyOut
    paid_revenue: MoneyOut
    value_per_day: list[ValueDay]


# ---------- Users (Super Admin) ----------


class AdminUserOut(BaseModel):
    id: int
    name: str
    phone: str
    email: str | None
    role: str
    status: str
    shop_id: int | None
    shop_name: str | None
    created_at: LocalDatetime


class UserStatusChange(BaseModel):
    action: Literal["suspend", "reactivate"]
