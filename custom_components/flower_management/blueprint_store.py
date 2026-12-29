"""Secure floorplan blueprint processing and filesystem storage for Flower Management.

Reuses Pillow decompression-bomb guards, magic-byte validation, EXIF auto-orientation,
and metadata stripping from `photo_store.py`, encoding high-resolution WebP overlays
(max side 2560 px) under `<ha_config>/flower_management/blueprints/<floor_id>/<uuid>.webp`.
"""

from __future__ import annotations

import shutil
from datetime import UTC, datetime
from pathlib import Path
from typing import Any
from uuid import uuid4

from homeassistant.core import HomeAssistant

from .const import (
    BLUEPRINT_DEFAULT_OPACITY,
    BLUEPRINT_DEFAULT_SPAN_M,
    BLUEPRINT_MAX_METERS_PER_PX,
    BLUEPRINT_MAX_SIDE_PX,
    BLUEPRINT_MIN_METERS_PER_PX,
    BLUEPRINT_WEBP_QUALITY,
    BLUEPRINTS_DIR_NAME,
    DOMAIN,
)
from .photo_store import (
    PhotoNotFoundError,
    PhotoValidationError,
    _encode_webp_with_size,
    load_and_sanitize_image,
    validate_safe_id,
    validate_safe_webp_filename,
)
from .status import format_iso_utc


def process_blueprint_bytes(raw_bytes: bytes) -> tuple[bytes, int, int]:
    """Validate, orient, strip EXIF, and encode a high-res blueprint WebP.

    Returns (webp_bytes, width_px, height_px).
    """
    clean = load_and_sanitize_image(raw_bytes)
    return _encode_webp_with_size(clean, BLUEPRINT_MAX_SIDE_PX, BLUEPRINT_WEBP_QUALITY)


def compute_default_meters_per_px(width_px: int, height_px: int) -> float:
    """Compute default meters_per_px so the longest image side spans 10.0 meters."""
    longest_side = max(1, width_px, height_px)
    raw = BLUEPRINT_DEFAULT_SPAN_M / longest_side
    clamped = max(BLUEPRINT_MIN_METERS_PER_PX, min(BLUEPRINT_MAX_METERS_PER_PX, raw))
    return round(clamped, 6)


class BlueprintStore:
    """Filesystem store for per-floor WebP blueprints with strict path containment."""

    def __init__(self, base_dir: Path) -> None:
        """Initialize the blueprint store rooted at base_dir."""
        self._base_dir = base_dir

    @classmethod
    def from_hass(cls, hass: HomeAssistant) -> BlueprintStore:
        """Create a BlueprintStore rooted at `<ha_config>/flower_management/blueprints`."""
        return cls(Path(hass.config.path(DOMAIN, BLUEPRINTS_DIR_NAME)))

    @property
    def base_dir(self) -> Path:
        """Return the resolved root directory for stored blueprints."""
        return self._base_dir.resolve()

    def _resolve_floor_dir(self, floor_id: str) -> Path:
        """Resolve and verify the per-floor blueprint directory stays inside base_dir."""
        safe_floor_id = validate_safe_id(floor_id, "floor_id")
        root = self.base_dir
        candidate = (root / safe_floor_id).resolve()
        if not candidate.is_relative_to(root) or candidate == root:
            raise PhotoValidationError("Invalid floor blueprint directory")
        return candidate

    def resolve_blueprint_path(self, floor_id: str, filename: str) -> Path:
        """Resolve and verify a blueprint file path stays strictly inside base_dir."""
        floor_dir = self._resolve_floor_dir(floor_id)
        safe_filename = validate_safe_webp_filename(filename)
        candidate = (floor_dir / safe_filename).resolve()
        if not candidate.is_relative_to(floor_dir):
            raise PhotoValidationError("Invalid blueprint path")
        return candidate

    def save_blueprint_sync(
        self,
        floor_id: str,
        raw_bytes: bytes,
        *,
        uploaded_at: str | None = None,
    ) -> dict[str, Any]:
        """Process raw upload bytes and persist a single WebP blueprint file."""
        floor_dir = self._resolve_floor_dir(floor_id)
        webp_bytes, width_px, height_px = process_blueprint_bytes(raw_bytes)

        blueprint_id = uuid4().hex
        filename = f"{blueprint_id}.webp"
        target_path = self.resolve_blueprint_path(floor_id, filename)

        floor_dir.mkdir(parents=True, exist_ok=True)
        try:
            target_path.write_bytes(webp_bytes)
        except OSError:
            target_path.unlink(missing_ok=True)
            raise

        ts_iso = uploaded_at or format_iso_utc(datetime.now(UTC))
        return {
            "id": blueprint_id,
            "filename": filename,
            "width_px": width_px,
            "height_px": height_px,
            "meters_per_px": compute_default_meters_per_px(width_px, height_px),
            "offset_x_m": 0.0,
            "offset_y_m": 0.0,
            "rotation_deg": 0,
            "opacity": BLUEPRINT_DEFAULT_OPACITY,
            "visible": True,
            "locked": False,
            "calibrated": False,
            "uploaded_at": ts_iso,
        }

    async def async_save_blueprint(
        self,
        hass: HomeAssistant,
        floor_id: str,
        raw_bytes: bytes,
        *,
        uploaded_at: str | None = None,
    ) -> dict[str, Any]:
        """Process and save a blueprint in the executor thread."""
        result: dict[str, Any] = await hass.async_add_executor_job(
            lambda: self.save_blueprint_sync(floor_id, raw_bytes, uploaded_at=uploaded_at)
        )
        return result

    def read_blueprint_sync(self, floor_id: str, filename: str) -> bytes:
        """Read a stored blueprint's bytes from disk, enforcing path containment."""
        path = self.resolve_blueprint_path(floor_id, filename)
        if not path.is_file():
            raise PhotoNotFoundError(f"Blueprint file not found: {filename}")
        return path.read_bytes()

    async def async_read_blueprint(
        self,
        hass: HomeAssistant,
        floor_id: str,
        filename: str,
    ) -> bytes:
        """Read a stored blueprint's bytes in the executor thread."""
        result: bytes = await hass.async_add_executor_job(
            self.read_blueprint_sync,
            floor_id,
            filename,
        )
        return result

    def delete_blueprint_file_sync(
        self,
        floor_id: str,
        blueprint: dict[str, Any],
    ) -> None:
        """Delete a stored blueprint WebP file and clean up empty floor directory."""
        fname = blueprint.get("filename")
        if fname:
            try:
                path = self.resolve_blueprint_path(floor_id, str(fname))
            except PhotoValidationError:
                return
            path.unlink(missing_ok=True)

        try:
            floor_dir = self._resolve_floor_dir(floor_id)
        except PhotoValidationError:
            return
        if floor_dir.is_dir() and not any(floor_dir.iterdir()):
            floor_dir.rmdir()

    async def async_delete_blueprint_file(
        self,
        hass: HomeAssistant,
        floor_id: str,
        blueprint: dict[str, Any],
    ) -> None:
        """Delete a blueprint file in the executor thread."""
        await hass.async_add_executor_job(
            self.delete_blueprint_file_sync,
            floor_id,
            blueprint,
        )

    def delete_floor_blueprints_sync(self, floor_id: str) -> None:
        """Delete all stored blueprint files for a floor."""
        try:
            floor_dir = self._resolve_floor_dir(floor_id)
        except PhotoValidationError:
            return
        if floor_dir.is_dir():
            shutil.rmtree(floor_dir, ignore_errors=True)

    async def async_delete_floor_blueprints(
        self,
        hass: HomeAssistant,
        floor_id: str,
    ) -> None:
        """Delete all stored blueprint files for a floor in the executor thread."""
        await hass.async_add_executor_job(
            self.delete_floor_blueprints_sync,
            floor_id,
        )
