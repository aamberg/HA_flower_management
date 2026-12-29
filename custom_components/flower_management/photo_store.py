"""Secure photo processing and filesystem storage for Flower Management.

Handles Pillow decompression-bomb guards, magic-byte format validation,
EXIF auto-orientation and metadata stripping, WebP full/thumbnail encoding,
and UUID-only path-contained storage under `<ha_config>/flower_management/photos/`.
"""

from __future__ import annotations

import io
import re
import shutil
import warnings
from datetime import UTC, datetime
from pathlib import Path
from typing import Any
from uuid import uuid4

from homeassistant.core import HomeAssistant
from PIL import Image, ImageOps, UnidentifiedImageError

from .const import (
    DOMAIN,
    PHOTO_ALLOWED_FORMATS,
    PHOTO_FULL_MAX_SIDE_PX,
    PHOTO_FULL_QUALITY,
    PHOTO_MAX_IMAGE_PIXELS,
    PHOTO_MAX_UPLOAD_BYTES,
    PHOTO_THUMB_MAX_SIDE_PX,
    PHOTO_THUMB_QUALITY,
    PHOTOS_DIR_NAME,
)
from .status import format_iso_utc

# Enforce global Pillow decompression-bomb ceiling at module import time.
Image.MAX_IMAGE_PIXELS = PHOTO_MAX_IMAGE_PIXELS

_SAFE_ID_RE = re.compile(r"^[A-Za-z0-9_-]{1,64}$")
_SAFE_FILENAME_RE = re.compile(r"^[A-Za-z0-9_-]{1,80}\.webp$")


class PhotoValidationError(ValueError):
    """Raised when an uploaded image or identifier fails validation."""


class PhotoTooLargeError(PhotoValidationError):
    """Raised when an uploaded image exceeds the 15 MB size limit."""


class PhotoNotFoundError(FileNotFoundError):
    """Raised when a requested photo file does not exist on disk."""


def validate_safe_id(value: str, label: str = "id") -> str:
    """Validate that an identifier contains only safe path-component characters."""
    if not isinstance(value, str) or not _SAFE_ID_RE.fullmatch(value):
        raise PhotoValidationError(f"Invalid {label}")
    return value


def validate_safe_webp_filename(filename: str) -> str:
    """Validate that a stored photo filename is a plain UUID-like .webp name."""
    if not isinstance(filename, str) or not _SAFE_FILENAME_RE.fullmatch(filename):
        raise PhotoValidationError("Invalid photo filename")
    return filename


def _strip_metadata_and_convert(image: Image.Image) -> Image.Image:
    """Auto-orient from EXIF, normalize color mode, and strip all metadata."""
    oriented = ImageOps.exif_transpose(image)
    has_alpha = oriented.mode in ("RGBA", "LA") or (
        oriented.mode == "P" and "transparency" in oriented.info
    )
    target_mode = "RGBA" if has_alpha else "RGB"
    converted = oriented.convert(target_mode)
    # Build a fresh Image from raw pixel data so zero EXIF/GPS/XMP/ICC info survives.
    clean = Image.frombytes(target_mode, converted.size, converted.tobytes())
    return clean


def _encode_webp_with_size(
    image: Image.Image, max_side_px: int, quality: int
) -> tuple[bytes, int, int]:
    """Resize down to max_side_px (preserving aspect ratio) and encode as WebP.

    Returns (webp_bytes, width_px, height_px).
    """
    resized = image.copy()
    resized.thumbnail((max_side_px, max_side_px), Image.Resampling.LANCZOS)
    buf = io.BytesIO()
    resized.save(buf, format="WEBP", quality=quality, method=4)
    return buf.getvalue(), resized.width, resized.height


def _encode_webp(image: Image.Image, max_side_px: int, quality: int) -> bytes:
    """Resize down to max_side_px (preserving aspect ratio) and encode as WebP."""
    data, _, _ = _encode_webp_with_size(image, max_side_px, quality)
    return data


def load_and_sanitize_image(raw_bytes: bytes) -> Image.Image:
    """Validate size, format, and pixel count, EXIF-orient, and strip metadata."""
    if not raw_bytes:
        raise PhotoValidationError("Uploaded file is empty")
    if len(raw_bytes) > PHOTO_MAX_UPLOAD_BYTES:
        raise PhotoTooLargeError(
            f"Uploaded file exceeds maximum size of {PHOTO_MAX_UPLOAD_BYTES} bytes"
        )

    Image.MAX_IMAGE_PIXELS = PHOTO_MAX_IMAGE_PIXELS

    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(io.BytesIO(raw_bytes)) as img:
                detected_format = (img.format or "").upper()
                if detected_format not in PHOTO_ALLOWED_FORMATS:
                    raise PhotoValidationError(
                        f"Unsupported image format: {detected_format or 'unknown'}"
                    )

                pixel_count = img.width * img.height
                if pixel_count <= 0 or pixel_count > PHOTO_MAX_IMAGE_PIXELS:
                    raise PhotoValidationError(
                        "Image dimensions exceed maximum allowed pixel count"
                    )

                img.load()
                return _strip_metadata_and_convert(img)
    except PhotoValidationError:
        raise
    except (Image.DecompressionBombError, Image.DecompressionBombWarning) as err:
        raise PhotoValidationError("Image exceeds decompression bomb pixel limit") from err
    except (UnidentifiedImageError, OSError, ValueError) as err:
        raise PhotoValidationError("Invalid or corrupted image file") from err


def process_photo_bytes(raw_bytes: bytes) -> tuple[bytes, bytes]:
    """Validate, orient, strip EXIF, and encode full + thumbnail WebP bytes.

    Returns (full_webp_bytes, thumb_webp_bytes).
    """
    clean = load_and_sanitize_image(raw_bytes)
    full_bytes = _encode_webp(clean, PHOTO_FULL_MAX_SIDE_PX, PHOTO_FULL_QUALITY)
    thumb_bytes = _encode_webp(clean, PHOTO_THUMB_MAX_SIDE_PX, PHOTO_THUMB_QUALITY)
    return full_bytes, thumb_bytes


class PhotoStore:
    """Filesystem store for per-flower WebP status photos with strict path containment."""

    def __init__(self, base_dir: Path) -> None:
        """Initialize the photo store rooted at base_dir."""
        self._base_dir = base_dir

    @classmethod
    def from_hass(cls, hass: HomeAssistant) -> PhotoStore:
        """Create a PhotoStore rooted at `<ha_config>/flower_management/photos`."""
        return cls(Path(hass.config.path(DOMAIN, PHOTOS_DIR_NAME)))

    @property
    def base_dir(self) -> Path:
        """Return the resolved root directory for stored photos."""
        return self._base_dir.resolve()

    def _resolve_flower_dir(self, flower_id: str) -> Path:
        """Resolve and verify the per-flower photo directory stays inside base_dir."""
        safe_flower_id = validate_safe_id(flower_id, "flower_id")
        root = self.base_dir
        candidate = (root / safe_flower_id).resolve()
        if not candidate.is_relative_to(root) or candidate == root:
            raise PhotoValidationError("Invalid flower photo directory")
        return candidate

    def resolve_photo_path(self, flower_id: str, filename: str) -> Path:
        """Resolve and verify a photo file path stays strictly inside base_dir."""
        flower_dir = self._resolve_flower_dir(flower_id)
        safe_filename = validate_safe_webp_filename(filename)
        candidate = (flower_dir / safe_filename).resolve()
        if not candidate.is_relative_to(flower_dir):
            raise PhotoValidationError("Invalid photo path")
        return candidate

    def save_photo_sync(
        self,
        flower_id: str,
        raw_bytes: bytes,
        *,
        timestamp: str | None = None,
    ) -> dict[str, Any]:
        """Process raw upload bytes and persist full + thumbnail WebP files."""
        flower_dir = self._resolve_flower_dir(flower_id)
        full_bytes, thumb_bytes = process_photo_bytes(raw_bytes)

        photo_id = uuid4().hex
        filename = f"{photo_id}.webp"
        thumb_filename = f"{photo_id}_thumb.webp"

        full_path = self.resolve_photo_path(flower_id, filename)
        thumb_path = self.resolve_photo_path(flower_id, thumb_filename)

        flower_dir.mkdir(parents=True, exist_ok=True)
        try:
            full_path.write_bytes(full_bytes)
            thumb_path.write_bytes(thumb_bytes)
        except OSError:
            full_path.unlink(missing_ok=True)
            thumb_path.unlink(missing_ok=True)
            raise

        ts_iso = timestamp or format_iso_utc(datetime.now(UTC))
        return {
            "id": photo_id,
            "timestamp": ts_iso,
            "filename": filename,
            "thumb_filename": thumb_filename,
        }

    async def async_save_photo(
        self,
        hass: HomeAssistant,
        flower_id: str,
        raw_bytes: bytes,
        *,
        timestamp: str | None = None,
    ) -> dict[str, Any]:
        """Process and save a photo in the executor thread."""
        result: dict[str, Any] = await hass.async_add_executor_job(
            lambda: self.save_photo_sync(flower_id, raw_bytes, timestamp=timestamp)
        )
        return result

    def read_photo_sync(self, flower_id: str, filename: str) -> bytes:
        """Read a stored photo's bytes from disk, enforcing path containment."""
        path = self.resolve_photo_path(flower_id, filename)
        if not path.is_file():
            raise PhotoNotFoundError(f"Photo file not found: {filename}")
        return path.read_bytes()

    async def async_read_photo(
        self,
        hass: HomeAssistant,
        flower_id: str,
        filename: str,
    ) -> bytes:
        """Read a stored photo's bytes in the executor thread."""
        result: bytes = await hass.async_add_executor_job(
            self.read_photo_sync,
            flower_id,
            filename,
        )
        return result

    def delete_photo_files_sync(
        self,
        flower_id: str,
        photo: dict[str, Any],
    ) -> None:
        """Delete full and thumbnail WebP files for a single photo."""
        for key in ("filename", "thumb_filename"):
            fname = photo.get(key)
            if not fname:
                continue
            try:
                path = self.resolve_photo_path(flower_id, str(fname))
            except PhotoValidationError:
                continue
            path.unlink(missing_ok=True)

        # Clean up empty flower directory if no files remain
        try:
            flower_dir = self._resolve_flower_dir(flower_id)
        except PhotoValidationError:
            return
        if flower_dir.is_dir() and not any(flower_dir.iterdir()):
            flower_dir.rmdir()

    async def async_delete_photo_files(
        self,
        hass: HomeAssistant,
        flower_id: str,
        photo: dict[str, Any],
    ) -> None:
        """Delete a single photo's files in the executor thread."""
        await hass.async_add_executor_job(
            self.delete_photo_files_sync,
            flower_id,
            photo,
        )

    def delete_flower_photos_sync(self, flower_id: str) -> None:
        """Delete all stored photo files for a flower."""
        try:
            flower_dir = self._resolve_flower_dir(flower_id)
        except PhotoValidationError:
            return
        if flower_dir.is_dir():
            shutil.rmtree(flower_dir, ignore_errors=True)

    async def async_delete_flower_photos(
        self,
        hass: HomeAssistant,
        flower_id: str,
    ) -> None:
        """Delete all stored photo files for a flower in the executor thread."""
        await hass.async_add_executor_job(
            self.delete_flower_photos_sync,
            flower_id,
        )
