"""Shop image (public) and business document (private) uploads, stored in the database."""

from io import BytesIO
from pathlib import Path

from PIL import Image
from sqlalchemy import func, select

from app.models import Shop, StoredFile
from app.models.enums import UserRole
from scripts.import_uploads import import_uploads


def png_bytes(width: int = 2000, height: int = 1000) -> bytes:
    buf = BytesIO()
    Image.new("RGB", (width, height), (30, 120, 200)).save(buf, format="PNG")
    return buf.getvalue()


def upload(client, url: str, headers: dict, content: bytes, name: str = "photo.png"):
    return client.post(url, headers=headers, files={"file": (name, content, "image/png")})


def test_shop_image_is_resized_served_and_replaced(client, make_shop, make_user, login) -> None:
    owner = make_user(UserRole.SHOP_OWNER)
    shop = make_shop(owner)
    headers = login(owner)

    r = upload(client, "/api/my-shop/image", headers, png_bytes())
    assert r.status_code == 200, r.text
    first_url = r.json()["image_url"]
    assert first_url.startswith(f"/uploads/shops/{shop.id}/") and first_url.endswith(".jpg")

    served = client.get(first_url)
    assert served.status_code == 200
    assert served.headers["content-type"] == "image/jpeg"
    assert "immutable" in served.headers["cache-control"]  # a new upload always gets a new URL
    image = Image.open(BytesIO(served.content))
    assert image.format == "JPEG" and image.size == (1200, 600)  # resized, ratio kept

    second_url = upload(client, "/api/my-shop/image", headers, png_bytes(800, 800)).json()["image_url"]
    assert second_url != first_url
    assert client.get(first_url).status_code == 404  # old file deleted
    assert client.get(second_url).status_code == 200


def test_fake_and_oversized_images_are_refused(client, make_shop, make_user, login) -> None:
    owner = make_user(UserRole.SHOP_OWNER)
    make_shop(owner)
    headers = login(owner)

    fake = upload(client, "/api/my-shop/image", headers, b"<script>alert(1)</script>", name="evil.png")
    assert fake.status_code == 422 and fake.json()["error"]["code"] == "INVALID_IMAGE"

    huge = upload(client, "/api/my-shop/image", headers, b"0" * (5 * 1024 * 1024 + 1))
    assert huge.status_code == 413 and huge.json()["error"]["code"] == "FILE_TOO_LARGE"


def test_document_is_private(client, db, make_shop, make_user, login, admin_headers) -> None:
    owner = make_user(UserRole.SHOP_OWNER)
    shop = make_shop(owner)
    owner_headers = login(owner)

    body = upload(client, "/api/my-shop/document", owner_headers, png_bytes(600, 800)).json()
    assert body["has_document"] is True
    assert "document_url" not in body  # the path is never shown

    # Stored as private: even its exact key is not served at a public URL.
    db.expire_all()
    stored = db.scalar(select(StoredFile).where(StoredFile.key == db.get(Shop, shop.id).document_url))
    assert stored is not None and stored.is_public is False
    assert client.get(f"/uploads/{stored.key}").status_code == 404

    mine = client.get("/api/my-shop/document", headers=owner_headers)
    assert mine.status_code == 200 and mine.content == stored.content
    assert mine.headers["cache-control"] == "private, no-store"
    assert client.get(f"/api/admin/shops/{shop.id}/document", headers=admin_headers).status_code == 200
    customer = login(make_user(UserRole.CUSTOMER))
    assert client.get(f"/api/admin/shops/{shop.id}/document", headers=customer).status_code == 403


def test_staff_cannot_upload(client, make_shop, add_staff, login) -> None:
    headers = login(add_staff(make_shop()))
    assert upload(client, "/api/my-shop/image", headers, png_bytes()).status_code == 403


def test_replacing_keeps_one_file_per_shop(client, db, make_shop, make_user, login) -> None:
    owner = make_user(UserRole.SHOP_OWNER)
    make_shop(owner)
    headers = login(owner)
    for _ in range(3):
        upload(client, "/api/my-shop/image", headers, png_bytes(400, 300))
        upload(client, "/api/my-shop/document", headers, png_bytes(300, 400))
    db.rollback()  # see the API's commits (MariaDB repeatable read)
    assert db.scalar(select(func.count()).select_from(StoredFile)) == 2  # old ones deleted, not piled up


def test_unknown_and_odd_paths_are_404(client) -> None:
    for path in ("/uploads/shops/1/nope.jpg", "/uploads/../app/main.py", "/uploads/" + "a" * 300):
        assert client.get(path).status_code == 404, path


def test_failed_upload_stores_nothing(client, db, make_shop, make_user, login) -> None:
    owner = make_user(UserRole.SHOP_OWNER)
    make_shop(owner)
    upload(client, "/api/my-shop/image", login(owner), b"not an image", name="x.png")
    db.rollback()
    assert db.scalar(select(func.count()).select_from(StoredFile)) == 0


def test_import_files_saved_on_disk_by_older_versions(client, db, make_shop, make_user, login, tmp_path: Path) -> None:
    owner = make_user(UserRole.SHOP_OWNER)
    shop = make_shop(owner)
    photo, document = png_bytes(10, 10), png_bytes(20, 20)
    (tmp_path / "public" / "shops" / str(shop.id)).mkdir(parents=True)
    (tmp_path / "private" / "shops" / str(shop.id)).mkdir(parents=True)
    (tmp_path / "public" / "shops" / str(shop.id) / "old.png").write_bytes(photo)
    (tmp_path / "private" / "shops" / str(shop.id) / "doc.png").write_bytes(document)
    (tmp_path / "public" / "notes.txt").write_text("not an upload")
    # the shop row points at the files the way older versions saved them
    shop.image_url = f"/uploads/shops/{shop.id}/old.png"
    shop.document_url = f"shops/{shop.id}/doc.png"
    db.commit()

    assert import_uploads(db, tmp_path) == (2, 0)
    assert import_uploads(db, tmp_path) == (0, 2)  # running again changes nothing

    served = client.get(shop.image_url)
    assert served.status_code == 200 and served.content == photo and served.headers["content-type"] == "image/png"
    doc = client.get("/api/my-shop/document", headers=login(owner))
    assert doc.status_code == 200 and doc.content == document
    assert client.get(f"/uploads/shops/{shop.id}/doc.png").status_code == 404  # private stays private
