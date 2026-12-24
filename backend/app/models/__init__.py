"""Import every model here so Alembic sees all tables in Base.metadata."""

from app.models.address import Address
from app.models.notification import Notification
from app.models.order import Order, OrderStatusHistory
from app.models.payment import Payment
from app.models.review import Review
from app.models.service import Service
from app.models.setting import PlatformSetting
from app.models.shop import Shop, ShopMember, ShopOpeningHours
from app.models.stored_file import StoredFile
from app.models.user import PasswordResetToken, RefreshToken, User

__all__ = [
    "Address",
    "Notification",
    "Order",
    "OrderStatusHistory",
    "Payment",
    "PasswordResetToken",
    "PlatformSetting",
    "RefreshToken",
    "Review",
    "Service",
    "Shop",
    "ShopMember",
    "ShopOpeningHours",
    "StoredFile",
    "User",
]
