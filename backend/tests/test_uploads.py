"""Shop image (public) and business document (private) uploads."""

from io import BytesIO
from pathlib import Path

from PIL import Image

from app.core.config import get_settings
from app.models.enums import UserRole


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


def test_document_is_private(client, make_shop, make_user, login, admin_headers) -> None:
    owner = make_user(UserRole.SHOP_OWNER)
    shop = make_shop(owner)
    owner_headers = login(owner)

    body = upload(client, "/api/my-shop/document", owner_headers, png_bytes(600, 800)).json()
    assert body["has_document"] is True
    assert "document_url" not in body  # the path is never shown

    # Not under the public folder, so no URL can reach it.
    private_files = list(Path(get_settings().private_upload_dir).rglob("*.jpg"))
    public_files = list(Path(get_settings().public_upload_dir).rglob("*.jpg"))
    assert len(private_files) == 1 and private_files[0] not in public_files

    assert client.get("/api/my-shop/document", headers=owner_headers).status_code == 200
    assert client.get(f"/api/admin/shops/{shop.id}/document", headers=admin_headers).status_code == 200
    customer = login(make_user(UserRole.CUSTOMER))
    assert client.get(f"/api/admin/shops/{shop.id}/document", headers=customer).status_code == 403


def test_staff_cannot_upload(client, make_shop, add_staff, login) -> None:
    headers = login(add_staff(make_shop()))
    assert upload(client, "/api/my-shop/image", headers, png_bytes()).status_code == 403
