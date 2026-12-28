"""Button entities for Flower Management (per-flower Water Now button)."""

from __future__ import annotations

from typing import Any

from homeassistant.components.button import ButtonEntity
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.device_registry import DeviceInfo
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from .const import DOMAIN, PANEL_TITLE, SIGNAL_STATE_UPDATED
from .coordinator import FlowerManagementCoordinator


class FlowerWaterButton(ButtonEntity):
    """Per-flower button that logs a watering event when pressed."""

    _attr_should_poll = False
    _attr_icon = "mdi:watering-can"

    def __init__(
        self,
        coordinator: FlowerManagementCoordinator,
        entry_id: str,
        flower_id: str,
    ) -> None:
        """Initialize the flower water button."""
        self._coordinator = coordinator
        self._flower_id = flower_id
        self._attr_unique_id = f"{DOMAIN}_flower_{flower_id}_water"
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
    def available(self) -> bool:
        return self._flower is not None

    @property
    def name(self) -> str:
        flower = self._flower
        base = flower["name"] if flower else self._flower_id
        return f"{base} Water"

    async def async_press(self) -> None:
        """Record a watering event immediately."""
        await self._coordinator.async_water_flower(self._flower_id)


async def async_setup_entry(
    hass: HomeAssistant,
    entry: ConfigEntry,
    async_add_entities: AddEntitiesCallback,
) -> None:
    """Set up dynamic per-flower Water button entities."""
    coordinator: FlowerManagementCoordinator = hass.data[DOMAIN][entry.entry_id]
    tracked: dict[str, FlowerWaterButton] = {}

    @callback
    def _sync_entities() -> None:
        new_entities: list[FlowerWaterButton] = []
        ent_reg = er.async_get(hass)
        current_ids = set(coordinator.data.get("flowers", {}).keys())

        for flower_id in sorted(current_ids - set(tracked.keys())):
            entity = FlowerWaterButton(coordinator, entry.entry_id, flower_id)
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
