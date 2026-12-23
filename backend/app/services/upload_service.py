"""Image uploads (PRD 8.1, 8.5): checked, resized, re-saved as JPEG.

Re-encoding with Pillow means only real image pixels are stored: a file that
only pretends to be an image (wrong extension, script inside) is refused.
"""

import uuid
from io import BytesIO
from pathlib import Path

from fastapi import UploadFile
from PIL import Image, ImageOps, UnidentifiedImageError

from app.core.config import get_settings
from app.core.errors import AppError

MAX_BYTES = 5 * 1024 * 1024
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


def _safe_child(base: Path, relative: str) -> Path:
    """Resolve base/relative and refuse anything that escapes base (e.g. '../')."""
    base = base.resolve()
    path = (base / relative).resolve()
    if not path.is_relative_to(base):
        raise AppError(400, "BAD_PATH", "Invalid file path.")
    return path


def _write(base: Path, folder: str, content: bytes) -> str:
    relative = f"{folder}/{uuid.uuid4().hex}.jpg"
    path = _safe_child(base, relative)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(content)
    return relative


def _delete(base: Path, relative: str | None) -> None:
    if relative:
        _safe_child(base, relative).unlink(missing_ok=True)


# ---------- Public shop image ----------

def save_shop_image(shop_id: int, file: UploadFile, old_url: str | None) -> str:
    """Returns the public URL, e.g. /uploads/shops/3/ab12....jpg"""
    base = get_settings().public_upload_dir
    relative = _write(base, f"shops/{shop_id}", _to_jpeg(_read_limited(file), max_width=1200))
    if old_url and old_url.startswith(PUBLIC_URL_PREFIX):
        _delete(base, old_url.removeprefix(PUBLIC_URL_PREFIX))
    return PUBLIC_URL_PREFIX + relative


# ---------- Private business document (Super Admin and owner only) ----------

def save_shop_document(shop_id: int, file: UploadFile, old_path: str | None) -> str:
    """Returns a path relative to the private folder. It is never served directly."""
    base = get_settings().private_upload_dir
    relative = _write(base, f"shops/{shop_id}", _to_jpeg(_read_limited(file), max_width=2000))
    _delete(base, old_path)
    return relative


def private_file_path(relative: str | None) -> Path:
    if not relative:
        raise AppError(404, "DOCUMENT_NOT_FOUND", "No document uploaded.")
    path = _safe_child(get_settings().private_upload_dir, relative)
    if not path.is_file():
        raise AppError(404, "DOCUMENT_NOT_FOUND", "No document uploaded.")
    return path
