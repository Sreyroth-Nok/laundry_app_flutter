"""Reusable FastAPI dependencies for authentication and permissions.

Usage in a route:

    @router.get("/me")
    def me(user: CurrentUser): ...

    @router.get("/admin/shops", dependencies=[Depends(require_roles(UserRole.SUPER_ADMIN))])
    def list_shops(): ...

    @router.get("/my-shop/orders")
    def my_orders(ctx: ShopCtx): ...          # owner or staff, ctx.shop is THEIR shop

    @router.put("/my-shop")
    def edit_shop(ctx: ShopOwnerCtx): ...     # owner only
"""

from dataclasses import dataclass
from typing import Annotated

import jwt
from fastapi import Depends, Query
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.core.security import decode_access_token
from app.db.session import get_db
from app.models import Shop, ShopMember, User
from app.models.enums import MemberRole, UserRole, UserStatus

DbSession = Annotated[Session, Depends(get_db)]

# auto_error=False: we raise our own 401 in the API's error format.
_bearer = HTTPBearer(auto_error=False, description="Paste the access_token from /api/auth/login")


def get_current_user(
    db: DbSession,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)],
) -> User:
    """Step 1 of every protected request: who is calling?"""
    if credentials is None:
        raise AppError(401, "NOT_AUTHENTICATED", "Missing access token.")
    try:
        payload = decode_access_token(credentials.credentials)
    except jwt.ExpiredSignatureError:
        raise AppError(401, "TOKEN_EXPIRED", "Access token expired. Refresh it.") from None
    except jwt.PyJWTError:
        raise AppError(401, "INVALID_TOKEN", "Invalid access token.") from None

    # Load the user from the database on every request, so a suspension or role
    # change takes effect immediately instead of when the token expires.
    user = db.get(User, int(payload["sub"]))
    if user is None:
        raise AppError(401, "INVALID_TOKEN", "Invalid access token.")
    if user.status != UserStatus.ACTIVE:
        raise AppError(403, "ACCOUNT_SUSPENDED", "This account has been suspended.")
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]


def require_roles(*roles: UserRole):
    """Step 2: is this kind of user allowed here?"""

    def _check(user: CurrentUser) -> User:
        if user.role not in roles:
            raise AppError(403, "FORBIDDEN", "You do not have permission to do this.")
        return user

    return _check


@dataclass
class ShopContext:
    user: User
    shop: Shop
    member_role: str

    @property
    def is_owner(self) -> bool:
        return self.member_role == MemberRole.OWNER


def get_shop_context(
    db: DbSession,
    user: Annotated[User, Depends(require_roles(UserRole.SHOP_OWNER, UserRole.SHOP_STAFF))],
) -> ShopContext:
    """Step 3 (shop routes): WHICH shop may this user act for?

    The shop always comes from shop_members, never from an id sent by the client.
    This is the data isolation rule (PRD 3.5): a shop user can only ever reach their own shop.
    """
    member = db.scalar(select(ShopMember).where(ShopMember.user_id == user.id))
    if member is None:
        raise AppError(403, "NO_SHOP", "This account is not linked to a shop.")
    shop = db.get(Shop, member.shop_id)
    if shop is None:
        raise AppError(403, "NO_SHOP", "This account is not linked to a shop.")
    return ShopContext(user=user, shop=shop, member_role=member.member_role)


ShopCtx = Annotated[ShopContext, Depends(get_shop_context)]


def require_shop_owner(ctx: ShopCtx) -> ShopContext:
    if not ctx.is_owner:
        raise AppError(403, "FORBIDDEN", "Only the shop owner can do this.")
    return ctx


ShopOwnerCtx = Annotated[ShopContext, Depends(require_shop_owner)]

# ---------- Pagination (?page=1&page_size=20) ----------

@dataclass
class PageParams:
    page: int
    page_size: int

    @property
    def offset(self) -> int:
        return (self.page - 1) * self.page_size


def get_page_params(
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 20,
) -> PageParams:
    return PageParams(page=page, page_size=page_size)


Pagination = Annotated[PageParams, Depends(get_page_params)]
