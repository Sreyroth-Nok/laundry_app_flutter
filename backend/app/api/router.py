from fastapi import APIRouter

from app.api.routes import addresses, admin, auth, health, my_shop, notifications, orders, payments, shops

api_router = APIRouter()
api_router.include_router(health.router)
api_router.include_router(auth.router)
api_router.include_router(shops.router)
api_router.include_router(my_shop.router)
api_router.include_router(addresses.router)
api_router.include_router(orders.router)
api_router.include_router(payments.router)
api_router.include_router(notifications.router)
api_router.include_router(admin.router)
