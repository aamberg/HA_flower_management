"""Image entities for Flower Management (per-flower latest status photo)."""

from __future__ import annotations

from datetime import datetime
from pathlib import Path
from typing import Any

from homeassistant.components.image import ImageEntity
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.device_registry import DeviceInfo
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from .const import DOMAIN, PANEL_TITLE, SIGNAL_STATE_UPDATED
from .coordinator import FlowerManagementCoordinator
from .status import parse_iso_datetime


class FlowerLatestImage(ImageEntity):
    """Per-flower image entity serving the latest uploaded WebP status photo."""

    _attr_should_poll = False
    _attr_content_type = "image/webp"

    def __init__(
        self,
        hass: HomeAssistant,
        coordinator: FlowerManagementCoordinator,
        entry_id: str,
        flower_id: str,
    ) -> None:
        """Initialize the latest photo image entity."""
        super().__init__(hass)
        self._coordinator = coordinator
        self._flower_id = flower_id
        self._attr_unique_id = f"{DOMAIN}_flower_{flower_id}_latest"
        self._attr_device_info = DeviceInfo(
            identifiers={(DOMAIN, entry_id)},
            name=PANEL_TITLE,
            manufacturer="HA Flower Management",
            model="Floorplan & Plant Tracker",
        )

    @property
    def _flower(self) -> dict[str, Any] | None:
        flower = self._coordinator.data.get("flowers", {}).get(self._flower_id)
        return flower if isinstance(flower, dict) else None

    @property
    def _latest_photo(self) -> dict[str, Any] | None:
        flower = self._flower
        if not flower:
            return None
        photos = flower.get("photos") or []
        return photos[-1] if photos else None

    @property
    def available(self) -> bool:
        return self._flower is not None

    @property
    def name(self) -> str:
        flower = self._flower
        base = flower["name"] if flower else self._flower_id
        return f"{base} Latest Photo"

    @property
    def image_last_updated(self) -> datetime | None:
        latest = self._latest_photo
        if not latest:
            return None
        return parse_iso_datetime(latest.get("timestamp"))

    async def async_image(self) -> bytes | None:
        """Return bytes of the latest status photo, enforcing strict path containment."""
        latest = self._latest_photo
        if not latest:
            return None

        filename = str(latest.get("filename") or "")
        if not filename or "/" in filename or "\\" in filename or ".." in filename:
            return None

        photos_root = self.hass.config.path(DOMAIN, "photos")
        result: bytes | None = await self.hass.async_add_executor_job(
            _read_latest_image_sync,
            photos_root,
            self._flower_id,
            filename,
        )
        return result


def _read_latest_image_sync(
    photos_root: str,
    flower_id: str,
    filename: str,
) -> bytes | None:
    """Resolve and read a flower's latest image bytes off the event loop."""
    base_dir = Path(photos_root).resolve()
    candidate = (base_dir / flower_id / filename).resolve()
    if not candidate.is_relative_to(base_dir) or not candidate.is_file():
        return None
    return candidate.read_bytes()


async def async_setup_entry(
    hass: HomeAssistant,
    entry: ConfigEntry,
    async_add_entities: AddEntitiesCallback,
) -> None:
    """Set up dynamic per-flower Latest Photo image entities."""
    coordinator: FlowerManagementCoordinator = hass.data[DOMAIN][entry.entry_id]
    tracked: dict[str, FlowerLatestImage] = {}

    @callback
    def _sync_entities() -> None:
        new_entities: list[FlowerLatestImage] = []
        ent_reg = er.async_get(hass)
        current_ids = set(coordinator.data.get("flowers", {}).keys())

        for flower_id in sorted(current_ids - set(tracked.keys())):
            entity = FlowerLatestImage(hass, coordinator, entry.entry_id, flower_id)
            tracked[flower_id] = entity
            new_entities.append(entity)

        for flower_id in list(tracked.keys()):
            if flower_id not in current_ids:
                entity = tracked.pop(flower_id)
                if entity.entity_id:
                    ent_reg.async_remove(entity.entity_id)
                if entity.hass is not None:
                    hass.async_create_task(entity.async_remove(force_remove=True))
            else:
                entity = tracked[flower_id]
                if entity.hass is not None:
                    entity.async_write_ha_state()

        if new_entities:
            async_add_entities(new_entities)

    _sync_entities()
    entry.async_on_unload(async_dispatcher_connect(hass, SIGNAL_STATE_UPDATED, _sync_entities))
