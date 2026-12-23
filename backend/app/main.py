from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.api.router import api_router
from app.core.config import get_settings
from app.core.errors import register_error_handlers


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(title=settings.app_name)

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    register_error_handlers(app)
    app.include_router(api_router, prefix=settings.api_prefix)

    # Public uploads (shop images) are plain files: GET /uploads/shops/3/ab12.jpg
    # Private uploads (business documents) are NOT mounted; they go through
    # permission-checked routes instead.
    settings.public_upload_dir.mkdir(parents=True, exist_ok=True)
    settings.private_upload_dir.mkdir(parents=True, exist_ok=True)
    app.mount("/uploads", StaticFiles(directory=settings.public_upload_dir), name="uploads")
    return app


app = create_app()
