"""Image uploads (PRD 8.1, 8.5): checked, resized, re-saved as JPEG, stored in the database.

Re-encoding with Pillow means only real image pixels are stored: a file that
only pretends to be an image (wrong extension, script inside) is refused.

Files live in the stored_files table, not on disk, so the app runs on hosts without a
lasting disk. The caller commits: the file and the shop field that points to it are
saved in the same transaction, so there is never a shop pointing at a missing file.
"""

import uuid
from io import BytesIO

from fastapi import UploadFile
from PIL import Image, ImageOps, UnidentifiedImageError
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.models import StoredFile

MAX_BYTES = 5 * 1024 * 1024
MAX_KEY_LENGTH = 200
ALLOWED_FORMATS = {"JPEG", "PNG", "WEBP"}
PUBLIC_URL_PREFIX = "/uploads/"


def _read_limited(file: UploadFile) -> bytes:
    data = file.file.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise AppError(413, "FILE_TOO_LARGE", "The file is larger than 5 MB.")
    if not data:
        raise AppError(422, "INVALID_IMAGE", "The file is empty.")
    return data


def _to_jpeg(data: bytes, max_width: int) -> bytes:
    try:
        image = Image.open(BytesIO(data))
        if image.format not in ALLOWED_FORMATS:
            raise AppError(422, "INVALID_IMAGE", "Upload a JPG, PNG or WebP image.")
        image = ImageOps.exif_transpose(image)  # respect phone camera rotation
        image = image.convert("RGB")
        if image.width > max_width:
            height = round(image.height * max_width / image.width)
            image = image.resize((max_width, height), Image.Resampling.LANCZOS)
        out = BytesIO()
        image.save(out, format="JPEG", quality=85, optimize=True)
        return out.getvalue()
    except AppError:
        raise
    except (UnidentifiedImageError, Image.DecompressionBombError, OSError, ValueError):
        raise AppError(422, "INVALID_IMAGE", "Upload a JPG, PNG or WebP image.") from None


def _store(db: Session, folder: str, content: bytes, *, public: bool) -> str:
    key = f"{folder}/{uuid.uuid4().hex}.jpg"
    db.add(StoredFile(key=key, is_public=public, content_type="image/jpeg", size=len(content), content=content))
    return key


def _delete(db: Session, key: str | None) -> None:
    if key:
        db.execute(delete(StoredFile).where(StoredFile.key == key))


def _find(db: Session, key: str | None, *, public: bool) -> StoredFile | None:
    if not key or len(key) > MAX_KEY_LENGTH:
        return None
    return db.scalar(select(StoredFile).where(StoredFile.key == key, StoredFile.is_public == public))


# ---------- Public shop image ----------

def save_shop_image(db: Session, shop_id: int, file: UploadFile, old_url: str | None) -> str:
    """Returns the public URL, e.g. /uploads/shops/3/ab12....jpg"""
    key = _store(db, f"shops/{shop_id}", _to_jpeg(_read_limited(file), max_width=1200), public=True)
    if old_url and old_url.startswith(PUBLIC_URL_PREFIX):
        _delete(db, old_url.removeprefix(PUBLIC_URL_PREFIX))
    return PUBLIC_URL_PREFIX + key


def public_file(db: Session, key: str) -> StoredFile:
    """GET /uploads/<key>. A private document is never found here, even with its exact key."""
    found = _find(db, key, public=True)
    if found is None:
        raise AppError(404, "FILE_NOT_FOUND", "File not found.")
    return found


# ---------- Private business document (Super Admin and owner only) ----------

def save_shop_document(db: Session, shop_id: int, file: UploadFile, old_key: str | None) -> str:
    """Returns the document's key. It is never served at a public URL."""
    key = _store(db, f"shops/{shop_id}", _to_jpeg(_read_limited(file), max_width=2000), public=False)
    _delete(db, old_key)
    return key


def private_file(db: Session, key: str | None) -> StoredFile:
    found = _find(db, key, public=False)
    if found is None:
        raise AppError(404, "DOCUMENT_NOT_FOUND", "No document uploaded.")
    return found
