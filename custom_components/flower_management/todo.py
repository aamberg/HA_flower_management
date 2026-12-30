"""Native Home Assistant To-Do list platform for Flower Management."""

from __future__ import annotations

from typing import Any

from homeassistant.components.todo import (
    TodoItem,
    TodoItemStatus,
    TodoListEntity,
    TodoListEntityFeature,
)
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, callback
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from .const import (
    CARE_EVENT_TYPE_FERTILIZE,
    CARE_EVENT_TYPE_ROTATE,
    CARE_TASK_STATUS_DUE_SOON,
    CARE_TASK_STATUS_OVERDUE,
    DOMAIN,
    REASON_LOW_MOISTURE,
    SIGNAL_STATE_UPDATED,
    STATUS_DUE_SOON,
    STATUS_OVERDUE,
)
from .coordinator import FlowerManagementCoordinator
from .sensor import _find_room_info, _find_zone_info, _hub_device_info
from .status import parse_iso_datetime


def _format_flower_location(
    coordinator: FlowerManagementCoordinator,
    flower: dict[str, Any],
) -> str | None:
    """Build a concise human-readable location label from room/zone names."""
    _, room = _find_room_info(coordinator, flower.get("room_id"))
    _, zone = _find_zone_info(coordinator, flower.get("zone_id"))
    room_name = str(room["name"]).strip() if room and room.get("name") else ""
    zone_name = str(zone["name"]).strip() if zone and zone.get("name") else ""
    if room_name and zone_name:
        return f"{room_name} / {zone_name}"
    if room_name:
        return room_name
    if zone_name:
        return zone_name
    return None


def _build_todo_description(status: dict[str, Any]) -> str:
    """Format a descriptive status reason for a plant care to-do item."""
    state = status.get("state")
    reason = status.get("reason")
    if state == STATUS_OVERDUE:
        if reason == REASON_LOW_MOISTURE:
            moisture_val = status.get("moisture_value")
            if moisture_val is not None:
                return f"Overdue: low soil moisture ({moisture_val:g}%)"
            return "Overdue: low soil moisture"
        return "Overdue: watering schedule"
    return "Due soon: watering schedule"


_CARE_TODO_TASKS: tuple[tuple[str, str, str, str], ...] = (
    (CARE_EVENT_TYPE_FERTILIZE, "fertilize_status", "Fertilize", "fertilizing"),
    (CARE_EVENT_TYPE_ROTATE, "rotate_status", "Rotate", "rotation"),
)


def _build_care_todo_description(task_state: str, label: str) -> str:
    """Format a descriptive status reason for a non-watering care to-do item."""
    if task_state == CARE_TASK_STATUS_OVERDUE:
        return f"Overdue: {label} schedule"
    return f"Due soon: {label} schedule"


class FlowerCareTodoListEntity(TodoListEntity):
    """To-Do list exposing overdue and due-soon plants as actionable care tasks."""

    _attr_should_poll = False
    _attr_icon = "mdi:watering-can"
    _attr_name = "Flower Management Care"
    _attr_supported_features = TodoListEntityFeature.UPDATE_TODO_ITEM

    def __init__(
        self,
        coordinator: FlowerManagementCoordinator,
        entry_id: str,
    ) -> None:
        """Initialize the plant care To-Do list entity."""
        self._coordinator = coordinator
        self._attr_unique_id = f"{DOMAIN}_care_todo"
        self._attr_device_info = _hub_device_info(entry_id)

    @property
    def todo_items(self) -> list[TodoItem]:
        """Return currently overdue and due-soon plants as NEEDS_ACTION items."""
        flowers = self._coordinator.data.get("flowers", {})
        statuses = self._coordinator.get_flower_statuses()
        candidates: list[tuple[int, float, str, str, TodoItem]] = []

        for flower_id, flower in flowers.items():
            status = statuses.get(flower_id, {})
            name = str(flower.get("name") or flower_id)
            location = _format_flower_location(self._coordinator, flower)
            state = status.get("state")

            if state in (STATUS_OVERDUE, STATUS_DUE_SOON):
                summary = f"Water {name} ({location})" if location else f"Water {name}"
                next_dt = parse_iso_datetime(status.get("next_water_at"))
                due_date = next_dt.date() if next_dt is not None else None
                hours_raw = status.get("hours_until_water")
                hours_sort = (
                    float(hours_raw) if isinstance(hours_raw, int | float) else float("-inf")
                )
                severity_rank = 0 if state == STATUS_OVERDUE else 1
                item = TodoItem(
                    uid=flower_id,
                    summary=summary,
                    status=TodoItemStatus.NEEDS_ACTION,
                    due=due_date,
                    description=_build_todo_description(status),
                )
                candidates.append((severity_rank, hours_sort, name.lower(), flower_id, item))

            for care_type, status_key, verb, desc_label in _CARE_TODO_TASKS:
                task_status = status.get(status_key)
                if not isinstance(task_status, dict):
                    continue
                task_state = task_status.get("state")
                if task_state not in (CARE_TASK_STATUS_OVERDUE, CARE_TASK_STATUS_DUE_SOON):
                    continue
                uid = f"{flower_id}:{care_type}"
                summary = f"{verb} {name} ({location})" if location else f"{verb} {name}"
                next_dt = parse_iso_datetime(task_status.get("next_at"))
                due_date = next_dt.date() if next_dt is not None else None
                hours_raw = task_status.get("hours_until")
                hours_sort = (
                    float(hours_raw) if isinstance(hours_raw, int | float) else float("-inf")
                )
                severity_rank = 0 if task_state == CARE_TASK_STATUS_OVERDUE else 1
                item = TodoItem(
                    uid=uid,
                    summary=summary,
                    status=TodoItemStatus.NEEDS_ACTION,
                    due=due_date,
                    description=_build_care_todo_description(str(task_state), desc_label),
                )
                candidates.append((severity_rank, hours_sort, name.lower(), uid, item))

        candidates.sort(key=lambda entry: (entry[0], entry[1], entry[2], entry[3]))
        return [entry[4] for entry in candidates]

    async def async_update_todo_item(self, item: TodoItem) -> None:
        """Complete a watering or care task when its To-Do item is checked off."""
        if item.status == TodoItemStatus.COMPLETED:
            if not item.uid:
                raise HomeAssistantError("To-Do item is missing flower UID")
            try:
                if ":" in item.uid:
                    flower_id, care_type = item.uid.rsplit(":", 1)
                    if care_type in (CARE_EVENT_TYPE_FERTILIZE, CARE_EVENT_TYPE_ROTATE):
                        await self._coordinator.async_log_care_event(flower_id, care_type)
                        return
                await self._coordinator.async_water_flower(item.uid)
            except (KeyError, ValueError) as err:
                raise HomeAssistantError(str(err)) from err
            return

        if self.hass is not None:
            self.async_write_ha_state()


async def async_setup_entry(
    hass: HomeAssistant,
    entry: ConfigEntry,
    async_add_entities: AddEntitiesCallback,
) -> None:
    """Set up the Flower Management Care To-Do list entity."""
    coordinator: FlowerManagementCoordinator = hass.data[DOMAIN][entry.entry_id]
    entity = FlowerCareTodoListEntity(coordinator, entry.entry_id)
    async_add_entities([entity])

    @callback
    def _handle_update() -> None:
        if entity.hass is not None:
            entity.async_write_ha_state()

    entry.async_on_unload(async_dispatcher_connect(hass, SIGNAL_STATE_UPDATED, _handle_update))
