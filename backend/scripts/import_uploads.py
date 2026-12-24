"""Copy files saved on disk by older versions into the database (stored_files).

Older versions kept uploads in UPLOAD_DIR: public/ (shop photos, served at /uploads/...)
and private/ (business documents). Shops point at them by path, e.g. "shops/3/ab12.jpg",
which is exactly the key a stored file gets, so after this import every existing photo
URL and document keeps working. Run once, from the backend folder:

    python -m scripts.import_uploads

Safe to run again: files already in the database are skipped. The disk files are left in
place; delete the folder yourself once the app shows the photos.
"""

import sys
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.db.session import SessionLocal
from app.models import StoredFile

CONTENT_TYPES = {".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp"}


def import_uploads(db: Session, upload_dir: Path) -> tuple[int, int]:
    """Returns (imported, skipped)."""
    existing = set(db.scalars(select(StoredFile.key)))
    imported = skipped = 0
    for folder, public in (("public", True), ("private", False)):
        base = upload_dir / folder
        if not base.is_dir():
            continue
        for path in sorted(base.rglob("*")):
            content_type = CONTENT_TYPES.get(path.suffix.lower())
            if not path.is_file() or content_type is None:
                continue
            key = path.relative_to(base).as_posix()
            if key in existing:
                skipped += 1
                continue
            content = path.read_bytes()
            db.add(StoredFile(key=key, is_public=public, content_type=content_type, size=len(content), content=content))
            existing.add(key)
            imported += 1
    db.commit()
    return imported, skipped


def main() -> int:
    upload_dir = Path(get_settings().upload_dir)
    if not upload_dir.is_dir():
        print(f"No upload folder at {upload_dir.resolve()}: nothing to import.")
        return 0
    with SessionLocal() as db:
        imported, skipped = import_uploads(db, upload_dir)
    print(f"Imported {imported} file(s), skipped {skipped} already in the database.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
