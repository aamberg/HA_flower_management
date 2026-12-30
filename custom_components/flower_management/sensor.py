"""Sensor entities for Flower Management (per-flower, per-room, per-zone & global summary)."""

from __future__ import annotations

from typing import Any, Literal

from homeassistant.components.sensor import SensorEntity, SensorStateClass
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.device_registry import DeviceInfo
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from .const import (
    DOMAIN,
    PANEL_TITLE,
    ROOM_STATUS_EMPTY,
    SIGNAL_STATE_UPDATED,
    STATUS_DUE_SOON,
    STATUS_OK,
    STATUS_OVERDUE,
    STATUS_UNKNOWN,
)
from .coordinator import FlowerManagementCoordinator


def _hub_device_info(entry_id: str) -> DeviceInfo:
    """Return shared DeviceInfo for the Flower Management integration hub."""
    return DeviceInfo(
        identifiers={(DOMAIN, entry_id)},
        name=PANEL_TITLE,
        manufacturer="HA Flower Management",
        model="Floorplan & Plant Tracker",
    )


def _find_room_info(
    coordinator: FlowerManagementCoordinator,
    room_id: str | None,
) -> tuple[str | None, dict[str, Any] | None]:
    """Return (floor_id, room_dict) for room_id across all floors."""
    if not room_id:
        return None, None
    for floor in coordinator.data.get("floors", []):
        room = floor.get("rooms", {}).get(room_id)
        if room is not None:
            return floor["id"], room
    return None, None


def _find_zone_info(
    coordinator: FlowerManagementCoordinator,
    zone_id: str | None,
) -> tuple[str | None, dict[str, Any] | None]:
    """Return (floor_id, zone_dict) for zone_id across all floors."""
    if not zone_id:
        return None, None
    for floor in coordinator.data.get("floors", []):
        zone = floor.get("zones", {}).get(zone_id)
        if zone is not None:
            return floor["id"], zone
    return None, None


class FlowerStatusSensor(SensorEntity):
    """Per-flower watering and moisture status sensor."""

    _attr_should_poll = False

    def __init__(
        self,
        coordinator: FlowerManagementCoordinator,
        entry_id: str,
        flower_id: str,
    ) -> None:
        """Initialize the flower status sensor."""
        self._coordinator = coordinator
        self._flower_id = flower_id
        self._attr_unique_id = f"{DOMAIN}_flower_{flower_id}_status"
        self._attr_device_info = _hub_device_info(entry_id)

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
        return f"{base} Status"

    @property
    def native_value(self) -> str:
        statuses = self._coordinator.get_flower_statuses()
        return str(statuses.get(self._flower_id, {}).get("state", STATUS_UNKNOWN))

    @property
    def icon(self) -> str:
        state = self.native_value
        if state == STATUS_OVERDUE:
            return "mdi:water-alert"
        if state == STATUS_DUE_SOON:
            return "mdi:water-outline"
        return "mdi:flower"

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        flower = self._flower
        if flower is None:
            return {"flower_id": self._flower_id}

        status = self._coordinator.get_flower_statuses().get(self._flower_id, {})
        room_id = flower.get("room_id")
        _, room = _find_room_info(self._coordinator, room_id)
        zone_id = flower.get("zone_id")
        _, zone = _find_zone_info(self._coordinator, zone_id)
        photos = flower.get("photos") or []
        latest_ai_note = photos[-1].get("ai_health_note") if photos else None

        fert_status = status.get("fertilize_status") or {}
        rot_status = status.get("rotate_status") or {}

        return {
            "flower_id": self._flower_id,
            "room_id": room_id,
            "room_name": room["name"] if room else None,
            "zone_id": zone_id,
            "zone_name": zone["name"] if zone else None,
            "floor_id": flower.get("floor_id"),
            "species": flower.get("species"),
            "last_watered_at": status.get("last_watered_at"),
            "next_water_at": status.get("next_water_at"),
            "hours_until_water": status.get("hours_until_water"),
            "watering_interval_days": flower.get("watering_interval_days"),
            "moisture_entity_id": flower.get("moisture_entity_id"),
            "moisture_value": status.get("moisture_value"),
            "is_snoozed": bool(status.get("is_snoozed", False)),
            "snoozed_until": status.get("snoozed_until"),
            "nfc_tag_id": flower.get("nfc_tag_id"),
            "ai_health_note": latest_ai_note,
            "fertilize_status": fert_status.get("state"),
            "next_fertilize_at": fert_status.get("next_at"),
            "rotate_status": rot_status.get("state"),
            "next_rotate_at": rot_status.get("next_at"),
            "is_quarantined": bool(status.get("is_quarantined", False)),
            "quarantine_note": status.get("quarantine_note"),
        }


class RoomFlowerStatusSensor(SensorEntity):
    """Per-room summary sensor aggregating worst watering severity."""

    _attr_should_poll = False
    _attr_icon = "mdi:floor-plan"

    def __init__(
        self,
        coordinator: FlowerManagementCoordinator,
        entry_id: str,
        room_id: str,
    ) -> None:
        """Initialize the room summary sensor."""
        self._coordinator = coordinator
        self._room_id = room_id
        self._attr_unique_id = f"{DOMAIN}_room_{room_id}_flower_status"
        self._attr_device_info = _hub_device_info(entry_id)

    @property
    def available(self) -> bool:
        _, room = _find_room_info(self._coordinator, self._room_id)
        return room is not None

    @property
    def name(self) -> str:
        _, room = _find_room_info(self._coordinator, self._room_id)
        base = room["name"] if room else self._room_id
        return f"{base} Flower Status"

    @property
    def native_value(self) -> str:
        room_statuses = self._coordinator.get_room_statuses()
        return str(room_statuses.get(self._room_id, {}).get("state", ROOM_STATUS_EMPTY))

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        floor_id, room = _find_room_info(self._coordinator, self._room_id)
        status = self._coordinator.get_room_statuses().get(self._room_id, {})
        return {
            "room_id": self._room_id,
            "room_name": room["name"] if room else None,
            "floor_id": floor_id,
            "total_flowers": status.get("total_flowers", 0),
            "overdue_count": status.get("overdue_count", 0),
            "due_soon_count": status.get("due_soon_count", 0),
            "ok_count": status.get("ok_count", 0),
            "unknown_count": status.get("unknown_count", 0),
            "flower_ids": status.get("flower_ids", []),
        }


class ZoneFlowerStatusSensor(SensorEntity):
    """Per-zone summary sensor aggregating worst watering severity."""

    _attr_should_poll = False
    _attr_icon = "mdi:vector-polygon"

    def __init__(
        self,
        coordinator: FlowerManagementCoordinator,
        entry_id: str,
        zone_id: str,
    ) -> None:
        """Initialize the zone summary sensor."""
        self._coordinator = coordinator
        self._zone_id = zone_id
        self._attr_unique_id = f"{DOMAIN}_zone_{zone_id}_flower_status"
        self._attr_device_info = _hub_device_info(entry_id)

    @property
    def available(self) -> bool:
        _, zone = _find_zone_info(self._coordinator, self._zone_id)
        return zone is not None

    @property
    def name(self) -> str:
        _, zone = _find_zone_info(self._coordinator, self._zone_id)
        base = zone["name"] if zone else self._zone_id
        return f"{base} Flower Status"

    @property
    def native_value(self) -> str:
        zone_statuses = self._coordinator.get_zone_statuses()
        return str(zone_statuses.get(self._zone_id, {}).get("state", ROOM_STATUS_EMPTY))

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        floor_id, zone = _find_zone_info(self._coordinator, self._zone_id)
        status = self._coordinator.get_zone_statuses().get(self._zone_id, {})
        return {
            "zone_id": self._zone_id,
            "zone_name": zone["name"] if zone else None,
            "floor_id": floor_id,
            "total_flowers": status.get("total_flowers", 0),
            "overdue_count": status.get("overdue_count", 0),
            "due_soon_count": status.get("due_soon_count", 0),
            "ok_count": status.get("ok_count", 0),
            "unknown_count": status.get("unknown_count", 0),
            "flower_ids": status.get("flower_ids", []),
        }


GlobalMetric = Literal["overdue_count", "due_soon_count", "total_plants"]

_GLOBAL_SENSOR_SPECS: dict[GlobalMetric, tuple[str, str]] = {
    "overdue_count": ("Flower Management Overdue Count", "mdi:water-alert"),
    "due_soon_count": ("Flower Management Due Soon Count", "mdi:water-outline"),
    "total_plants": ("Flower Management Total Plants", "mdi:flower"),
}


class FlowerGlobalSummarySensor(SensorEntity):
    """Hub-level numeric summary sensor for overdue, due-soon, or total plants."""

    _attr_should_poll = False
    _attr_state_class = SensorStateClass.MEASUREMENT
    _attr_native_unit_of_measurement = "plants"

    def __init__(
        self,
        coordinator: FlowerManagementCoordinator,
        entry_id: str,
        metric: GlobalMetric,
    ) -> None:
        """Initialize a global summary sensor."""
        self._coordinator = coordinator
        self._metric = metric
        name, icon = _GLOBAL_SENSOR_SPECS[metric]
        self._attr_name = name
        self._attr_icon = icon
        self._attr_unique_id = f"{DOMAIN}_{metric}"
        self._attr_device_info = _hub_device_info(entry_id)

    def _collect_sorted_flowers(self, target_state: str | None = None) -> list[tuple[str, str]]:
        """Return sorted (flower_id, name) pairs, optionally filtered by status state."""
        flowers = self._coordinator.data.get("flowers", {})
        statuses = self._coordinator.get_flower_statuses()
        matches: list[tuple[str, str]] = []
        for flower_id, flower in flowers.items():
            if target_state is not None:
                state = statuses.get(flower_id, {}).get("state", STATUS_UNKNOWN)
                if state != target_state:
                    continue
            matches.append((flower_id, str(flower.get("name") or flower_id)))
        matches.sort(key=lambda item: (item[1].lower(), item[0]))
        return matches

    @property
    def native_value(self) -> int:
        if self._metric == "overdue_count":
            return len(self._collect_sorted_flowers(STATUS_OVERDUE))
        if self._metric == "due_soon_count":
            return len(self._collect_sorted_flowers(STATUS_DUE_SOON))
        return len(self._coordinator.data.get("flowers", {}))

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        if self._metric == "overdue_count":
            matches = self._collect_sorted_flowers(STATUS_OVERDUE)
            return {
                "flower_ids": [fid for fid, _ in matches],
                "flower_names": [name for _, name in matches],
            }
        if self._metric == "due_soon_count":
            matches = self._collect_sorted_flowers(STATUS_DUE_SOON)
            return {
                "flower_ids": [fid for fid, _ in matches],
                "flower_names": [name for _, name in matches],
            }

        flowers = self._coordinator.data.get("flowers", {})
        statuses = self._coordinator.get_flower_statuses()
        overdue_count = 0
        due_soon_count = 0
        ok_count = 0
        unknown_count = 0
        snoozed_count = 0
        for flower_id in flowers:
            st = statuses.get(flower_id, {})
            state = st.get("state", STATUS_UNKNOWN)
            if state == STATUS_OVERDUE:
                overdue_count += 1
            elif state == STATUS_DUE_SOON:
                due_soon_count += 1
            elif state == STATUS_OK:
                ok_count += 1
            else:
                unknown_count += 1
            if st.get("is_snoozed"):
                snoozed_count += 1

        all_flowers = self._collect_sorted_flowers()
        return {
            "overdue_count": overdue_count,
            "due_soon_count": due_soon_count,
            "ok_count": ok_count,
            "unknown_count": unknown_count,
            "snoozed_count": snoozed_count,
            "flower_ids": [fid for fid, _ in all_flowers],
        }


async def async_setup_entry(
    hass: HomeAssistant,
    entry: ConfigEntry,
    async_add_entities: AddEntitiesCallback,
) -> None:
    """Set up global summary sensors and dynamic Flower, Room, and Zone status sensors."""
    coordinator: FlowerManagementCoordinator = hass.data[DOMAIN][entry.entry_id]
    global_sensors: list[FlowerGlobalSummarySensor] = [
        FlowerGlobalSummarySensor(coordinator, entry.entry_id, "overdue_count"),
        FlowerGlobalSummarySensor(coordinator, entry.entry_id, "due_soon_count"),
        FlowerGlobalSummarySensor(coordinator, entry.entry_id, "total_plants"),
    ]
    async_add_entities(global_sensors)

    tracked_flowers: dict[str, FlowerStatusSensor] = {}
    tracked_rooms: dict[str, RoomFlowerStatusSensor] = {}
    tracked_zones: dict[str, ZoneFlowerStatusSensor] = {}

    @callback
    def _sync_entities() -> None:
        new_entities: list[SensorEntity] = []
        ent_reg = er.async_get(hass)

        for summary_sensor in global_sensors:
            if summary_sensor.hass is not None:
                summary_sensor.async_write_ha_state()

        current_flower_ids = set(coordinator.data.get("flowers", {}).keys())
        for flower_id in sorted(current_flower_ids - set(tracked_flowers.keys())):
            entity = FlowerStatusSensor(coordinator, entry.entry_id, flower_id)
            tracked_flowers[flower_id] = entity
            new_entities.append(entity)

        for flower_id in list(tracked_flowers.keys()):
            if flower_id not in current_flower_ids:
                entity = tracked_flowers.pop(flower_id)
                if entity.entity_id:
                    ent_reg.async_remove(entity.entity_id)
                if entity.hass is not None:
                    hass.async_create_task(entity.async_remove(force_remove=True))
            else:
                entity = tracked_flowers[flower_id]
                if entity.hass is not None:
                    entity.async_write_ha_state()

        current_room_ids: set[str] = set()
        for floor in coordinator.data.get("floors", []):
            current_room_ids.update(floor.get("rooms", {}).keys())

        for room_id in sorted(current_room_ids - set(tracked_rooms.keys())):
            entity = RoomFlowerStatusSensor(coordinator, entry.entry_id, room_id)
            tracked_rooms[room_id] = entity
            new_entities.append(entity)

        for room_id in list(tracked_rooms.keys()):
            if room_id not in current_room_ids:
                entity = tracked_rooms.pop(room_id)
                if entity.entity_id:
                    ent_reg.async_remove(entity.entity_id)
                if entity.hass is not None:
                    hass.async_create_task(entity.async_remove(force_remove=True))
            else:
                entity = tracked_rooms[room_id]
                if entity.hass is not None:
                    entity.async_write_ha_state()

        current_zone_ids: set[str] = set()
        for floor in coordinator.data.get("floors", []):
            current_zone_ids.update(floor.get("zones", {}).keys())

        for zone_id in sorted(current_zone_ids - set(tracked_zones.keys())):
            entity = ZoneFlowerStatusSensor(coordinator, entry.entry_id, zone_id)
            tracked_zones[zone_id] = entity
            new_entities.append(entity)

        for zone_id in list(tracked_zones.keys()):
            if zone_id not in current_zone_ids:
                entity = tracked_zones.pop(zone_id)
                if entity.entity_id:
                    ent_reg.async_remove(entity.entity_id)
                if entity.hass is not None:
                    hass.async_create_task(entity.async_remove(force_remove=True))
            else:
                entity = tracked_zones[zone_id]
                if entity.hass is not None:
                    entity.async_write_ha_state()

        if new_entities:
            async_add_entities(new_entities)

    _sync_entities()
    entry.async_on_unload(async_dispatcher_connect(hass, SIGNAL_STATE_UPDATED, _sync_entities))
