"""GET /uploads/<key>: public shop photos, read from the database.

Mounted at the site root (not under /api), so photo URLs stay the same as when the files
were on disk, and nginx / the Vite dev proxy forward /uploads unchanged."""

from fastapi import APIRouter, Response

from app.api.deps import DbSession
from app.models import StoredFile
from app.services import upload_service

router = APIRouter(tags=["files"])

# Every upload gets a new random name, so a URL's content never changes: browsers and
# proxies may keep it for a year.
PUBLIC_CACHE = "public, max-age=31536000, immutable"
# Business documents are personal data: never kept in any cache.
PRIVATE_CACHE = "private, no-store"


def file_response(stored: StoredFile, *, public: bool) -> Response:
    return Response(
        content=stored.content,
        media_type=stored.content_type,
        headers={"Cache-Control": PUBLIC_CACHE if public else PRIVATE_CACHE},
    )


@router.get("/uploads/{key:path}", response_class=Response)
def public_upload(key: str, db: DbSession) -> Response:
    return file_response(upload_service.public_file(db, key), public=True)
