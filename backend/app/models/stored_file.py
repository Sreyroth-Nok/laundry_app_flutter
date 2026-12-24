from sqlalchemy import Boolean, Integer, LargeBinary, String
from sqlalchemy.dialects import mysql
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, CreatedAtMixin, IdMixin


class StoredFile(IdMixin, CreatedAtMixin, Base):
    """An uploaded file, kept IN the database so the app needs no disk of its own
    (free hosts such as Render wipe their disk on every restart).

    key is the path the rest of the app uses, e.g. "shops/3/ab12....jpg":
    a shop photo is served at /uploads/<key> when is_public; a business document
    is never public and only goes out through permission-checked routes."""

    __tablename__ = "stored_files"

    key: Mapped[str] = mapped_column(String(200), unique=True)
    is_public: Mapped[bool] = mapped_column(Boolean)
    content_type: Mapped[str] = mapped_column(String(50))
    size: Mapped[int] = mapped_column(Integer)
    # MEDIUMBLOB (up to 16 MB) on MySQL/MariaDB/TiDB; uploads are at most a few MB after resizing.
    content: Mapped[bytes] = mapped_column(LargeBinary().with_variant(mysql.MEDIUMBLOB(), "mysql"))
