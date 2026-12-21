"""Unit tests for PhotoStore and Pillow WebP processing pipeline."""

from __future__ import annotations

import io
import re
from pathlib import Path

import pytest
from PIL import Image

from custom_components.flower_management.const import (
    PHOTO_FULL_MAX_SIDE_PX,
    PHOTO_MAX_UPLOAD_BYTES,
    PHOTO_THUMB_MAX_SIDE_PX,
)
from custom_components.flower_management.photo_store import (
    PhotoNotFoundError,
    PhotoStore,
    PhotoTooLargeError,
    PhotoValidationError,
    process_photo_bytes,
)


def _make_image_bytes(
    size: tuple[int, int],
    *,
    fmt: str = "JPEG",
    mode: str = "RGB",
    color: tuple[int, ...] = (46, 125, 50),
    exif: Image.Exif | None = None,
) -> bytes:
    img = Image.new(mode, size, color)
    buf = io.BytesIO()
    save_kwargs: dict[str, object] = {"format": fmt}
    if exif is not None:
        save_kwargs["exif"] = exif.tobytes()
    img.save(buf, **save_kwargs)
    return buf.getvalue()


def test_process_photo_resizes_to_full_and_thumb_webp() -> None:
    raw = _make_image_bytes((2000, 1000), fmt="JPEG")
    full_bytes, thumb_bytes = process_photo_bytes(raw)

    with Image.open(io.BytesIO(full_bytes)) as full_img:
        assert full_img.format == "WEBP"
        assert full_img.size == (PHOTO_FULL_MAX_SIDE_PX, 640)

    with Image.open(io.BytesIO(thumb_bytes)) as thumb_img:
        assert thumb_img.format == "WEBP"
        assert thumb_img.size == (PHOTO_THUMB_MAX_SIDE_PX, 160)


def test_process_photo_does_not_upscale_small_png_and_preserves_alpha() -> None:
    raw = _make_image_bytes((200, 150), fmt="PNG", mode="RGBA", color=(10, 200, 80, 128))
    full_bytes, thumb_bytes = process_photo_bytes(raw)

    with Image.open(io.BytesIO(full_bytes)) as full_img:
        assert full_img.format == "WEBP"
        assert full_img.size == (200, 150)
        assert full_img.mode == "RGBA"

    with Image.open(io.BytesIO(thumb_bytes)) as thumb_img:
        assert thumb_img.format == "WEBP"
        assert thumb_img.size == (200, 150)


def test_process_photo_exif_auto_orients_and_strips_metadata() -> None:
    exif = Image.Exif()
    exif[274] = 6  # Orientation: 90 deg CW -> 400x200 becomes 200x400
    exif[271] = "SecretCameraMake"
    exif[315] = "PrivateHomeOwnerGPS"

    raw = _make_image_bytes((400, 200), fmt="JPEG", exif=exif)
    assert b"SecretCameraMake" in raw

    full_bytes, thumb_bytes = process_photo_bytes(raw)

    with Image.open(io.BytesIO(full_bytes)) as full_img:
        assert full_img.size == (200, 400)
        assert len(full_img.getexif()) == 0
    assert b"SecretCameraMake" not in full_bytes
    assert b"PrivateHomeOwnerGPS" not in full_bytes
    assert b"SecretCameraMake" not in thumb_bytes


def test_process_photo_rejects_empty_oversized_invalid_and_unsupported() -> None:
    with pytest.raises(PhotoValidationError, match="empty"):
        process_photo_bytes(b"")

    with pytest.raises(PhotoTooLargeError):
        process_photo_bytes(b"\x00" * (PHOTO_MAX_UPLOAD_BYTES + 1))

    # Disguised non-image payload
    with pytest.raises(PhotoValidationError):
        process_photo_bytes(b"<html><script>alert(1)</script></html>")

    # Valid BMP image, but BMP is not in allowed formats
    bmp_bytes = _make_image_bytes((100, 100), fmt="BMP")
    with pytest.raises(PhotoValidationError, match="Unsupported image format"):
        process_photo_bytes(bmp_bytes)


def test_process_photo_rejects_decompression_bomb() -> None:
    # Solid-color 6000x5000 PNG compresses to ~100 KB but expands to 30M pixels (> 25M limit)
    prev_limit = Image.MAX_IMAGE_PIXELS
    try:
        Image.MAX_IMAGE_PIXELS = None
        bomb_bytes = _make_image_bytes((6000, 5000), fmt="PNG")
    finally:
        Image.MAX_IMAGE_PIXELS = prev_limit

    assert len(bomb_bytes) < 1_000_000
    with pytest.raises(PhotoValidationError):
        process_photo_bytes(bomb_bytes)


def test_photo_store_uuid_paths_read_delete_and_traversal_guards(tmp_path: Path) -> None:
    store = PhotoStore(tmp_path / "photos")
    raw = _make_image_bytes((640, 480), fmt="JPEG")

    photo = store.save_photo_sync("flower_1", raw)
    assert re.fullmatch(r"[0-9a-f]{32}", photo["id"])
    assert photo["filename"] == f"{photo['id']}.webp"
    assert photo["thumb_filename"] == f"{photo['id']}_thumb.webp"

    full_data = store.read_photo_sync("flower_1", photo["filename"])
    thumb_data = store.read_photo_sync("flower_1", photo["thumb_filename"])
    assert full_data.startswith(b"RIFF")
    assert thumb_data.startswith(b"RIFF")

    # Traversal attempts rejected
    for bad_flower_id in ("../escape", "a/b", "flower\\1", "", ".."):
        with pytest.raises(PhotoValidationError):
            store.save_photo_sync(bad_flower_id, raw)

    for bad_filename in ("../../etc/passwd", "../x.webp", "a/b.webp", "photo.jpg"):
        with pytest.raises(PhotoValidationError):
            store.read_photo_sync("flower_1", bad_filename)

    # Missing file raises PhotoNotFoundError
    with pytest.raises(PhotoNotFoundError):
        store.read_photo_sync("flower_1", "nonexistent.webp")

    # Deleting photo removes both files and empty directory
    store.delete_photo_files_sync("flower_1", photo)
    assert not (tmp_path / "photos" / "flower_1").exists()

    # Deleting all photos for a flower cleans up entire directory
    p1 = store.save_photo_sync("flower_2", raw)
    p2 = store.save_photo_sync("flower_2", raw)
    assert (tmp_path / "photos" / "flower_2" / p1["filename"]).is_file()
    assert (tmp_path / "photos" / "flower_2" / p2["filename"]).is_file()
    store.delete_flower_photos_sync("flower_2")
    assert not (tmp_path / "photos" / "flower_2").exists()
